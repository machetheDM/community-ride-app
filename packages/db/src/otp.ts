import { randomInt } from "node:crypto";
import { recordAudit, type AuditWriter } from "./audit";
import { hashesEqual, keyedHash } from "./crypto";
import { saClock } from "./habits";
import { isSaMobile, maskPhone } from "./phone";
import { isReviewPhone } from "./review";
import { bulksmsTransport } from "./sms-bulksms";
import type { Prisma } from "./generated/prisma/index";

/**
 * One-time sign-in codes, for the API (`/api/auth/*`) and the merchant portal
 * (`@ride/db/otp`). The rules are shared; the codes are not (`portalOtpStore`).
 *
 * Both used to keep their own sign-in logic, and the portal's was a phone number
 * with no code at all (threat model PA-1). One module means one set of limits, and
 * a fix lands in both places at once.
 *
 * The limits, and the attack each one answers:
 *
 * - **One live code per phone.** A new code voids the earlier ones. Verify used to
 *   accept any unexpired code, so fifty requests made every guess fifty times
 *   likelier (AU-2).
 * - **Five guesses per code**, then it is burned. Counted in the row, so spreading
 *   guesses across addresses does not help (AU-1).
 * - **A lockout per phone**: ten wrong guesses in fifteen minutes, across codes,
 *   refuses even the right code until the window passes. Without it, requesting a
 *   fresh code after every fifth guess would reset the per-code limit.
 * - **A send cap per phone**: three codes in fifteen minutes and ten a day, against
 *   SMS bombing a victim and against pumping paid messages (AU-3).
 *
 * With all four, an attacker gets at most fifty guesses a day at a million codes.
 *
 * - **A ceiling for the whole platform**: `SMS_DAILY_CEILING` codes a South African
 *   day (default 500), counted in Postgres (`SmsDailyCount`), so it holds across
 *   every instance. The per-phone caps do not bound spend across many numbers
 *   (AU-9); this does. Past it, sign-in answers 503 and one audit row a day says so.
 *
 * Takes the database client as a parameter rather than importing the singleton, so
 * the rules are tested against an in-memory fake and never need a database.
 */

const OTP_HASH_KEY = "OTP_HASH_KEY";

export const OTP_DIGITS = 6;
export const OTP_TTL_MS = 10 * 60_000;
export const MAX_ATTEMPTS_PER_CODE = 5;
export const LOCKOUT_FAILURES = 10;
export const LOCKOUT_WINDOW_MS = 15 * 60_000;
export const SEND_CAP_SHORT = 3;
export const SEND_CAP_SHORT_WINDOW_MS = 15 * 60_000;
export const SEND_CAP_DAILY = 10;
const DAY_MS = 24 * 60 * 60_000;

/** Every filter the rules use, written out because two tables share them (`portalOtpStore`).
 *  Type aliases, not interfaces: an interface does not fit the tests' fake database. */
type OtpCodeWhere = {
  id?: string;
  phone?: string;
  used?: boolean;
  attempts?: { lt: number } | { gte: number };
  expiresAt?: { gt: Date };
  createdAt?: { gt: Date };
};

type OtpCodeChange = {
  used?: boolean;
  attempts?: { increment: number } | { decrement: number };
};

/**
 * The slice of the Prisma client this module needs. Narrow on purpose: the fake in
 * the tests implements exactly this, so a query the rules depend on cannot be added
 * here without the tests seeing it.
 */
export interface OtpStore extends AuditWriter {
  smsDailyCount: {
    updateMany(args: {
      where: Prisma.SmsDailyCountWhereInput;
      data: Prisma.SmsDailyCountUpdateManyMutationInput;
    }): Promise<{ count: number }>;
    createMany(args: {
      data: { day: string; sent: number };
      skipDuplicates: true;
    }): Promise<{ count: number }>;
  };
  otpCode: {
    findMany(args: {
      where: OtpCodeWhere;
      select: { createdAt: true; attempts: true };
      orderBy: { createdAt: "asc" };
    }): Promise<Array<{ createdAt: Date; attempts: number }>>;
    findFirst(args: {
      where: OtpCodeWhere;
      select: { id: true; codeHash: true };
      orderBy: { createdAt: "desc" };
    }): Promise<{ id: string; codeHash: string } | null>;
    create(args: {
      data: { phone: string; codeHash: string; expiresAt: Date; createdAt: Date };
      select: { id: true };
    }): Promise<{ id: string }>;
    updateMany(args: {
      where: OtpCodeWhere;
      data: OtpCodeChange;
    }): Promise<{ count: number }>;
  };
  /** How this store's codes are hashed. The apps' own key when not given. */
  hashCode?(code: string): string;
}

/**
 * The portal's codes: their own table, and a key the API does not hold (threat
 * model OC-8). `ride_api` may read and write `OtpCode`, so while the two shared it,
 * whoever took over the API could write a code for an admin's number.
 *
 * Table and key travel together in one store, so a caller cannot pair one with the
 * other. The key is the portal's session secret, which only the portal reads
 * (`infra/gcp/secrets.tf`), with a label in front so that a code's hash can never
 * stand for anything else made with that secret.
 *
 * A number that uses both has separate send caps and lockouts, so nobody can lock an
 * admin out of the portal by asking the apps' sign-in for codes. The platform's daily
 * count covers both.
 */
export function portalOtpStore(
  db: Pick<OtpStore, "smsDailyCount" | "auditLog"> & { portalOtpCode: OtpStore["otpCode"] }
): OtpStore {
  return {
    smsDailyCount: db.smsDailyCount,
    auditLog: db.auditLog,
    otpCode: db.portalOtpCode,
    hashCode: (code) => keyedHash(`portal-sign-in-code:${code}`, "PORTAL_SESSION_SECRET"),
  };
}

const hashFor = (db: OtpStore, code: string) => (db.hashCode ? db.hashCode(code) : keyedHash(code, OTP_HASH_KEY));

// ── SMS ─────────────────────────────────────────────────────────────────────

/** Whatever delivers the text. A real provider plugs in here (`SMS_PROVIDER`). */
export interface SmsTransport {
  send(to: string, text: string): Promise<void>;
}

/**
 * Prints the message to the server console, and only in development, so a
 * developer can sign in locally without a provider.
 *
 * Silent in every other environment. It shows the code, and a code in a
 * production log is a sign-in for anyone who can read the logs.
 */
export const consoleSmsTransport: SmsTransport = {
  async send(to, text) {
    if (process.env.NODE_ENV !== "development") return;
    console.info(`[sms:console] to ${maskPhone(to)}: ${text}`);
  },
};

export interface SmsEnv {
  NODE_ENV?: string;
  SMS_PROVIDER?: string;
  BULKSMS_TOKEN_ID?: string;
  BULKSMS_TOKEN_SECRET?: string;
}

/**
 * The transport this environment can honestly use, or null when there is none.
 *
 * `SMS_PROVIDER` names the provider:
 *
 * - `bulksms` (ADR 0016): BulkSMS.com, with `BULKSMS_TOKEN_ID` and
 *   `BULKSMS_TOKEN_SECRET`. Either secret missing means no transport, in any
 *   environment: a half-configured provider would fail every send.
 * - `console`, or unset: the development console, never in production.
 *
 * Anything else, and production without BulkSMS, is null, and the caller must say
 * so (503) rather than claim a code was sent: the old route answered "OTP sent" to
 * every request while nothing could deliver it.
 */
export function smsTransportFromEnv(env: SmsEnv = process.env): SmsTransport | null {
  const provider = env.SMS_PROVIDER?.trim() ?? "";
  if (provider === "bulksms") {
    const tokenId = env.BULKSMS_TOKEN_ID?.trim() ?? "";
    const tokenSecret = env.BULKSMS_TOKEN_SECRET?.trim() ?? "";
    if (!tokenId || !tokenSecret) return null;
    return bulksmsTransport({ tokenId, tokenSecret });
  }
  if (env.NODE_ENV === "production") return null;
  if (provider === "" || provider === "console") return consoleSmsTransport;
  return null;
}

export { SmsSendError, type SmsFailure } from "./sms-bulksms";

// ── The platform's daily ceiling (AU-9) ─────────────────────────────────────

export const DEFAULT_SMS_DAILY_CEILING = 500;

/**
 * `SMS_DAILY_CEILING`: codes the whole platform may send in a South African day.
 * A whole number, 0 or more (0 stops every send, a switch for an attack). Unset or
 * unreadable is the default, never "no limit".
 */
export function smsDailyCeilingFromEnv(env: { SMS_DAILY_CEILING?: string; [name: string]: string | undefined } = process.env): number {
  const raw = env.SMS_DAILY_CEILING?.trim() ?? "";
  if (!/^\d{1,7}$/.test(raw)) return DEFAULT_SMS_DAILY_CEILING;
  return Number(raw);
}

/** Seconds until the next South African midnight, when the day's count starts again. */
function secondsToSaMidnight(now: Date): number {
  const { minute } = saClock(now);
  const secondsIntoDay = minute * 60 + now.getUTCSeconds();
  return Math.max(1, 24 * 60 * 60 - secondsIntoDay);
}

/**
 * Takes one send from today's allowance, or reports that none is left.
 *
 * Every step is a single statement, so two instances can never both take the last
 * send: Postgres re-checks `sent < ceiling` on the locked row before it updates.
 * The first send of a day creates the row; if another instance created it first,
 * the insert does nothing and the conditional update is tried again.
 *
 * `enforce: false` counts the send without refusing it (the portal, see
 * `IssueOtpOptions.exemptFromCeiling`).
 */
async function takeDailySend(db: OtpStore, day: string, ceiling: number, enforce: boolean): Promise<boolean> {
  const where = enforce ? { day, sent: { lt: ceiling } } : { day };
  const bump = () => db.smsDailyCount.updateMany({ where, data: { sent: { increment: 1 } } });
  if ((await bump()).count === 1) return true;
  if (enforce && ceiling < 1) return false;
  const created = await db.smsDailyCount.createMany({ data: { day, sent: 1 }, skipDuplicates: true });
  if (created.count === 1) return true;
  return (await bump()).count === 1;
}

/** Marks the day's ceiling as reached, once; true only for the call that marked it. */
async function markCeilingReached(db: OtpStore, day: string, now: Date): Promise<boolean> {
  // A ceiling of 0 refuses before the day has a row; otherwise this does nothing.
  await db.smsDailyCount.createMany({ data: { day, sent: 0 }, skipDuplicates: true });
  const marked = await db.smsDailyCount.updateMany({
    where: { day, ceilingReachedAt: null },
    data: { ceilingReachedAt: now },
  });
  return marked.count === 1;
}

// ── Issue ───────────────────────────────────────────────────────────────────

export type IssueOtpResult =
  | { ok: true; code: string; expiresAt: Date }
  | { ok: false; reason: "send_cap" | "platform_ceiling"; retryAfterSeconds: number };

export interface IssueOtpOptions {
  sms: SmsTransport;
  /** Injected by tests; the database's own clock is never consulted. */
  now?: Date;
  /** Codes the platform may send today; `SMS_DAILY_CEILING` when not given. */
  dailyCeiling?: number;
  /**
   * Counted against the ceiling but never refused by it. Only for the portal, which
   * sends codes to merchant and admin numbers it already holds, so it cannot be used
   * to pump messages, and an admin must still be able to sign in during an attack.
   */
  exemptFromCeiling?: boolean;
  /**
   * The fixed code of a review account (`@ride/db/review`, ADR 0022): stored in place of a
   * random one, and no SMS is sent, because the number reaches no phone. Every other rule holds.
   */
  reviewCode?: string;
}

/** The one SMS a person receives: one GSM-7 segment, the brand first (no sender ID in South Africa). */
export function otpMessage(code: string): string {
  return `Kasi Move: your sign-in code is ${code}. It expires in 10 minutes. Never share it.`;
}

/** Six digits from the CSPRNG, zero-padded so all million codes are possible. */
function generateCode(): string {
  return randomInt(0, 10 ** OTP_DIGITS).toString().padStart(OTP_DIGITS, "0");
}

/**
 * Issues a code for a normalised South African mobile and sends it.
 *
 * Returns the code so the API can echo it in development; a caller must never
 * return it to a client in any other environment.
 */
export async function issueOtp(db: OtpStore, phone: string, options: IssueOtpOptions): Promise<IssueOtpResult> {
  // A guard, not validation: callers normalise first. It stops a future caller
  // from sending paid messages to a number the platform does not serve.
  // The two are kept apart: a fixed code never goes to a number a person can hold.
  const { reviewCode } = options;
  if (reviewCode === undefined ? !isSaMobile(phone) : !isReviewPhone(phone)) {
    throw new Error("issueOtp expects a normalised South African mobile number");
  }
  const now = options.now ?? new Date();
  const nowMs = now.getTime();

  const today = await db.otpCode.findMany({
    where: { phone, createdAt: { gt: new Date(nowMs - DAY_MS) } },
    select: { createdAt: true, attempts: true },
    orderBy: { createdAt: "asc" },
  });
  const recent = today.filter((row) => row.createdAt.getTime() > nowMs - SEND_CAP_SHORT_WINDOW_MS);

  if (recent.length >= SEND_CAP_SHORT || today.length >= SEND_CAP_DAILY) {
    // The earliest send that has to age out of its window before another fits.
    const freesAt =
      today.length >= SEND_CAP_DAILY
        ? today[today.length - SEND_CAP_DAILY].createdAt.getTime() + DAY_MS
        : recent[recent.length - SEND_CAP_SHORT].createdAt.getTime() + SEND_CAP_SHORT_WINDOW_MS;
    return { ok: false, reason: "send_cap", retryAfterSeconds: Math.max(1, Math.ceil((freesAt - nowMs) / 1000)) };
  }

  // The whole platform's allowance, after the phone's own caps so one number
  // hammering its cap spends none of it (AU-9).
  const ceiling = options.dailyCeiling ?? smsDailyCeilingFromEnv();
  const day = saClock(now).day;
  if (reviewCode === undefined && !(await takeDailySend(db, day, ceiling, !options.exemptFromCeiling))) {
    if (await markCeilingReached(db, day, now)) {
      // One row a day, never one per refused request: the refusals are the attack.
      await recordAudit(db, {
        action: "auth.otp.ceiling_reached",
        entityType: "SmsDailyCount",
        entityId: day,
        detail: { ceiling },
      });
    }
    return { ok: false, reason: "platform_ceiling", retryAfterSeconds: secondsToSaMidnight(now) };
  }

  // Void every earlier live code before the new one exists, so a phone never
  // holds more than one guessable code.
  await db.otpCode.updateMany({ where: { phone, used: false }, data: { used: true } });

  const code = reviewCode ?? generateCode();
  const expiresAt = new Date(nowMs + OTP_TTL_MS);
  const row = await db.otpCode.create({
    data: { phone, codeHash: hashFor(db, code), expiresAt, createdAt: now },
    select: { id: true },
  });

  if (reviewCode !== undefined) return { ok: true, code, expiresAt };

  try {
    await options.sms.send(phone, otpMessage(code));
  } catch (error) {
    // Nobody received this code, so nobody should be able to guess it either.
    // The row still counts towards the send cap, and the send towards the
    // platform's ceiling: a failing provider is not a reason to let one phone
    // trigger unlimited attempts at sending, and a timed-out send may have gone.
    await db.otpCode.updateMany({ where: { id: row.id }, data: { used: true } });
    throw error;
  }

  return { ok: true, code, expiresAt };
}

// ── Verify ──────────────────────────────────────────────────────────────────

/**
 * The reasons are for logs and the audit trail. The HTTP layer shows one message
 * for all three, so a response never tells an attacker whether the code was
 * wrong, gone, or the phone is locked.
 */
export type VerifyOtpResult =
  | { ok: true }
  | { ok: false; reason: "wrong_code" | "no_live_code" | "locked" };

export async function verifyOtp(
  db: OtpStore,
  phone: string,
  code: string,
  options: { now?: Date } = {}
): Promise<VerifyOtpResult> {
  const now = options.now ?? new Date();
  const nowMs = now.getTime();

  // Not a guess at all, so it neither matches nor counts.
  if (!/^\d+$/.test(code) || code.length !== OTP_DIGITS) return { ok: false, reason: "wrong_code" };

  // Lockout first: while locked, even the right code is refused.
  //
  // There is no timestamp per guess, only a counter per code. A guess can only be
  // made while its code is live, so every guess in the last fifteen minutes was
  // made against a code that expired less than fifteen minutes ago. Counting those
  // codes is conservative: a guess can be counted for up to one code lifetime
  // longer than the window, and never for less.
  const window = await db.otpCode.findMany({
    where: { phone, expiresAt: { gt: new Date(nowMs - LOCKOUT_WINDOW_MS) } },
    select: { createdAt: true, attempts: true },
    orderBy: { createdAt: "asc" },
  });
  const failures = window.reduce((sum, row) => sum + row.attempts, 0);
  if (failures >= LOCKOUT_FAILURES) return { ok: false, reason: "locked" };

  // Only the latest live code. Looked up by phone, never by hash: a lookup by
  // `codeHash` is what let any of several live codes match, and it compares in
  // the database rather than in constant time.
  const live = await db.otpCode.findFirst({
    where: { phone, used: false, expiresAt: { gt: now } },
    select: { id: true, codeHash: true },
    orderBy: { createdAt: "desc" },
  });
  if (!live) return { ok: false, reason: "no_live_code" };

  // Claim the attempt before comparing. Read-then-compare-then-increment lets a
  // burst of parallel guesses all compare against the same count of zero; one
  // conditional update means at most five comparisons per code however many
  // requests arrive at once.
  const claimed = await db.otpCode.updateMany({
    where: { id: live.id, used: false, attempts: { lt: MAX_ATTEMPTS_PER_CODE } },
    data: { attempts: { increment: 1 } },
  });
  if (claimed.count === 0) return { ok: false, reason: "no_live_code" };

  if (hashesEqual(hashFor(db, code), live.codeHash)) {
    // Conditional on `used: false`, so two parallel requests with the right code
    // cannot both sign in with it. The claimed attempt is handed back: `attempts`
    // counts wrong guesses, and the lockout sums it.
    const consumed = await db.otpCode.updateMany({
      where: { id: live.id, used: false },
      data: { used: true, attempts: { decrement: 1 } },
    });
    return consumed.count === 1 ? { ok: true } : { ok: false, reason: "no_live_code" };
  }

  // Burn at the limit. Conditional on the stored count, not on the value read
  // above, which a parallel request may already have moved.
  await db.otpCode.updateMany({
    where: { id: live.id, attempts: { gte: MAX_ATTEMPTS_PER_CODE } },
    data: { used: true },
  });
  return { ok: false, reason: "wrong_code" };
}

export { normaliseSaMobile, isSaMobile, maskPhone } from "./phone";
