import { createHmac, timingSafeEqual } from "node:crypto";
import { requireSecret } from "./crypto";

/**
 * The merchant portal's session token (`@ride/db/session`).
 *
 * The cookie used to be `JSON.stringify({ userId, merchantId, name })`, unsigned,
 * so anyone could write `{"merchantId": "<someone else's>"}` into their browser
 * and become that merchant (threat model PA-2). It is now an HMAC-SHA256 signature
 * over a minimal payload, under a secret only the portal holds.
 *
 * Signed, not encrypted: the payload carries an id, a role and two timestamps,
 * nothing personal, and what matters is that it cannot be forged or altered. It
 * also carries no merchant id; the portal reads that from the database on every
 * request, so a cookie can never point at another merchant's data.
 *
 * Pure node:crypto. The cookie handling lives in the portal, which is the only
 * place `next/headers` exists.
 */

export const PORTAL_SESSION_COOKIE = "portal_session";

/** Twelve hours: a working day, after which the merchant signs in again. */
export const PORTAL_SESSION_TTL_SECONDS = 12 * 60 * 60;

export type PortalRole = "MERCHANT" | "ADMIN";

export interface PortalSessionPayload {
  userId: string;
  role: PortalRole;
  /** Copied from `User.tokenVersion`; bumping that column revokes the session. */
  tokenVersion: number;
  /**
   * True when an admin also passed the authenticator app (ADR 0023). The portal refuses an
   * ADMIN session without it, so no way of starting a session can leave the second step out.
   */
  secondStep?: true;
  /** Seconds since the epoch, like a JWT. */
  iat: number;
  exp: number;
}

const VERSION = "v1";
/** Allowance for a clock that runs slightly ahead on the machine that signed. */
const CLOCK_SKEW_SECONDS = 60;
/** Far larger than any real token, small enough that parsing a hostile one is cheap. */
const MAX_TOKEN_LENGTH = 1024;

export interface SessionKeyOptions {
  /** Defaults to `PORTAL_SESSION_SECRET`, which fails closed in production. */
  secret?: string;
  /** Milliseconds since the epoch; injected by tests. */
  now?: number;
}

function secretFrom(options: SessionKeyOptions): string {
  return options.secret ?? requireSecret("PORTAL_SESSION_SECRET");
}

function mac(secret: string, signed: string): Buffer {
  return createHmac("sha256", secret).update(signed).digest();
}

export function signPortalSession(
  subject: { userId: string; role: PortalRole; tokenVersion: number; secondStep?: true },
  options: SessionKeyOptions & { ttlSeconds?: number } = {}
): string {
  const iat = Math.floor((options.now ?? Date.now()) / 1000);
  const payload: PortalSessionPayload = {
    userId: subject.userId,
    role: subject.role,
    tokenVersion: subject.tokenVersion,
    ...(subject.secondStep ? { secondStep: true as const } : {}),
    iat,
    exp: iat + (options.ttlSeconds ?? PORTAL_SESSION_TTL_SECONDS),
  };
  return seal(VERSION, payload, options);
}

function seal(version: string, payload: object, options: SessionKeyOptions): string {
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signed = `${version}.${body}`;
  return `${signed}.${mac(secretFrom(options), signed).toString("base64url")}`;
}

/** The payload under a genuine signature of this version, or null. The version is signed too. */
function unseal(token: string | undefined | null, wanted: string, options: SessionKeyOptions): unknown {
  if (!token || token.length > MAX_TOKEN_LENGTH) return null;
  const parts = token.split(".");
  if (parts.length !== 3 || parts[0] !== wanted) return null;
  const [version, body, signature] = parts;

  // The secret is resolved outside any try: a missing secret in production must
  // surface as an error, not be mistaken for a bad cookie and quietly sign
  // everyone out.
  const expected = mac(secretFrom(options), `${version}.${body}`);
  const given = Buffer.from(signature, "base64url");
  // timingSafeEqual throws on unequal lengths, and the length of a MAC is public.
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;

  try {
    return JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

function isCurrent(times: { iat: number; exp: number }, options: SessionKeyOptions): boolean {
  const nowSeconds = Math.floor((options.now ?? Date.now()) / 1000);
  return times.exp > nowSeconds && times.iat <= nowSeconds + CLOCK_SKEW_SECONDS;
}

function isPayload(value: unknown): value is PortalSessionPayload {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.userId === "string" &&
    v.userId.length > 0 &&
    (v.role === "MERCHANT" || v.role === "ADMIN") &&
    Number.isInteger(v.tokenVersion) &&
    (v.tokenVersion as number) >= 0 &&
    (v.secondStep === undefined || v.secondStep === true) &&
    Number.isInteger(v.iat) &&
    Number.isInteger(v.exp)
  );
}

/**
 * Returns the payload of a genuine, unexpired token, or null.
 *
 * Verifying the signature is only the first half: the caller must still load the
 * user and compare `isActive`, `tokenVersion` and the role, because a validly
 * signed token outlives a suspension otherwise.
 */
export function verifyPortalSession(
  token: string | undefined | null,
  options: SessionKeyOptions = {}
): PortalSessionPayload | null {
  const payload = unseal(token, VERSION, options);
  return isPayload(payload) && isCurrent(payload, options) ? payload : null;
}

// ── A sign-in half done (ADR 0023) ──────────────────────────────────────────

export const PORTAL_TICKET_COOKIE = "portal_step";
/** Ten minutes, the life of the SMS code before it. */
export const PORTAL_TICKET_TTL_SECONDS = 10 * 60;

/**
 * What an admin has already proved, between the steps of signing in:
 *
 * - `second-step`: the SMS code; the authenticator app's code is still to come.
 * - `set-up`: the SMS code, and there is no app yet. Carries the new app's secret.
 * - `passed`: both, with the new recovery codes on the screen.
 * - `replace`: signed in, and has just shown a code to move to another phone. Carries its secret.
 */
export type PortalTicketPurpose = "second-step" | "set-up" | "passed" | "replace";

export interface PortalTicketPayload {
  purpose: PortalTicketPurpose;
  userId: string;
  tokenVersion: number;
  /** The new app's secret, encrypted: kept by this browser alone until a code confirms it. */
  secretEnc?: string;
  iat: number;
  exp: number;
}

const TICKET_VERSION = "t1";
const PURPOSES: readonly string[] = ["second-step", "set-up", "passed", "replace"] satisfies PortalTicketPurpose[];

/** Signed under its own version, so a ticket is never taken for a session, or the reverse. */
export function signPortalTicket(
  ticket: { purpose: PortalTicketPurpose; userId: string; tokenVersion: number; secretEnc?: string },
  options: SessionKeyOptions = {}
): string {
  const iat = Math.floor((options.now ?? Date.now()) / 1000);
  const { purpose, userId, tokenVersion, secretEnc } = ticket;
  const payload: PortalTicketPayload = { purpose, userId, tokenVersion, secretEnc, iat, exp: iat + PORTAL_TICKET_TTL_SECONDS };
  return seal(TICKET_VERSION, payload, options);
}

function isTicket(value: unknown): value is PortalTicketPayload {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    PURPOSES.includes(v.purpose as string) &&
    typeof v.userId === "string" &&
    v.userId.length > 0 &&
    Number.isInteger(v.tokenVersion) &&
    (v.secretEnc === undefined || typeof v.secretEnc === "string") &&
    Number.isInteger(v.iat) &&
    Number.isInteger(v.exp)
  );
}

/** A genuine, unexpired ticket for exactly this purpose, or null. The caller loads the user again. */
export function verifyPortalTicket(
  token: string | undefined | null,
  purpose: PortalTicketPurpose,
  options: SessionKeyOptions = {}
): PortalTicketPayload | null {
  const payload = unseal(token, TICKET_VERSION, options);
  return isTicket(payload) && payload.purpose === purpose && isCurrent(payload, options) ? payload : null;
}
