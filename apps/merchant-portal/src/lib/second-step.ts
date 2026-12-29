import "server-only";
import { cookies } from "next/headers";
import { encode } from "uqr";
import { hasAuthenticator } from "@ride/db/admin-authenticator";
import { decryptField, encryptField } from "@ride/db/crypto";
import {
  PORTAL_TICKET_COOKIE,
  PORTAL_TICKET_TTL_SECONDS,
  signPortalTicket,
  verifyPortalTicket,
  type PortalTicketPayload,
  type PortalTicketPurpose,
} from "@ride/db/session";
import { newTotpSecret, otpauthUri } from "@ride/db/totp";
import { BRAND } from "./brand";
import { prisma } from "./prisma";
import { cookieOptions } from "./session";

/**
 * An admin's second step (ADR 0023): the ticket that remembers a half-finished sign-in, and the
 * QR code that sets up an authenticator app. The rules are in `@ride/db/admin-authenticator`.
 */

/** What the set-up screen shows. Drawn here on the server: no outside service sees the secret. */
export interface AppSetUp {
  /** The QR code as one SVG path on a square of `size` modules. */
  qrPath: string;
  size: number;
  /** The same secret in groups of four, to type in when the camera cannot be used. */
  key: string;
  /** Opens the app directly when the portal is on the same phone or tablet. */
  link: string;
}

/** Wrong and used codes read the same, and say what to do about either. */
export const CODE_REFUSED = "That code is not right, or it was used already. Wait for the next one, then try again.";
export const TOO_MANY_CODES = "Too many wrong codes. Wait 15 minutes, then try again.";
export const SET_UP_REFUSED =
  "That code does not match. Type the code the app shows now. If it still fails, set your phone's time to automatic.";
export const STEP_EXPIRED = "That took longer than 10 minutes. Please sign in again.";

export function drawSetUp(secret: string, phone: string): AppSetUp {
  // A laptop's demo must not be mistaken for the live portal in the owner's app.
  const issuer = process.env.NODE_ENV === "production" ? BRAND : `${BRAND} (test)`;
  const link = otpauthUri({ secret, issuer, account: `admin ending ${phone.slice(-4)}` });
  // The least error correction, so the squares are as large as they can be: a screen has no
  // scratches, and a cheap camera needs size. The four modules of white around it are the standard's.
  const { data, size } = encode(link, { ecc: "L", border: 4 });
  // One shape per run of dark modules in a row.
  const qrPath = data
    .flatMap((row, y) => [...row.map((dark) => (dark ? "1" : "0")).join("").matchAll(/1+/g)].map((run) => `M${run.index} ${y}h${run[0].length}v1h-${run[0].length}z`))
    .join("");
  return { qrPath, size, key: secret.match(/.{1,4}/g)!.join(" "), link };
}

/** Call only from a Server Action, like every function here that writes a cookie. */
export async function giveTicket(ticket: {
  purpose: PortalTicketPurpose;
  userId: string;
  tokenVersion: number;
  secret?: string;
}): Promise<void> {
  const { secret, ...rest } = ticket;
  const store = await cookies();
  store.set(PORTAL_TICKET_COOKIE, signPortalTicket({ ...rest, secretEnc: secret && encryptField(secret) }), {
    ...cookieOptions(),
    maxAge: PORTAL_TICKET_TTL_SECONDS,
  });
}

export async function dropTicket(): Promise<void> {
  const store = await cookies();
  store.set(PORTAL_TICKET_COOKIE, "", { ...cookieOptions(), maxAge: 0 });
}

export async function readTicket(purpose: PortalTicketPurpose): Promise<PortalTicketPayload | null> {
  const store = await cookies();
  return verifyPortalTicket(store.get(PORTAL_TICKET_COOKIE)?.value, purpose);
}

/** The new app's secret a ticket carries. */
export function ticketSecret(ticket: PortalTicketPayload): string {
  if (!ticket.secretEnc) throw new Error("This ticket carries no secret");
  return decryptField(ticket.secretEnc);
}

/** The admin a sign-in ticket names, if they may still sign in: read again at every step. */
export async function ticketAdmin(ticket: PortalTicketPayload) {
  const user = await prisma.user.findUnique({
    where: { id: ticket.userId },
    select: { id: true, phone: true, role: true, isActive: true, tokenVersion: true },
  });
  if (!user || !user.isActive || user.role !== "ADMIN" || user.tokenVersion !== ticket.tokenVersion) return null;
  return { ...user, role: "ADMIN" as const };
}

/** What an admin does after the SMS code: show a code from their app, or set one up. */
export async function startSecondStep(admin: { id: string; phone: string; tokenVersion: number }): Promise<AppSetUp | null> {
  const who = { userId: admin.id, tokenVersion: admin.tokenVersion };
  if (await hasAuthenticator(prisma, admin.id)) {
    await giveTicket({ purpose: "second-step", ...who });
    return null;
  }
  const secret = newTotpSecret();
  await giveTicket({ purpose: "set-up", ...who, secret });
  return drawSetUp(secret, admin.phone);
}
