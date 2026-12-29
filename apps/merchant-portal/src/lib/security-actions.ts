"use server";

import { checkSecondStep, renewRecoveryCodes, replaceAuthenticator } from "@ride/db/admin-authenticator";
import { newTotpSecret } from "@ride/db/totp";
import { revalidatePath } from "next/cache";
import { auditPortal } from "./audit";
import { prisma } from "./prisma";
import {
  CODE_REFUSED,
  drawSetUp,
  dropTicket,
  giveTicket,
  readTicket,
  SET_UP_REFUSED,
  ticketAdmin,
  ticketSecret,
  TOO_MANY_CODES,
  type AppSetUp,
} from "./second-step";
import { sessionFor, type PortalSession } from "./session";

/**
 * "Sign-in security": an admin's own authenticator app and recovery codes (ADR 0023).
 *
 * Every export is a public endpoint, so each checks the session itself. Each also asks for a
 * fresh code: a signed-in browser left open must not be enough to change the lock.
 */

const NOT_SIGNED_IN = "Your session has ended. Sign in again.";
const page = "/dashboard/security";
const typedCode = (form: FormData) => String(form.get("code") ?? "").slice(0, 40).replace(/\s+/g, "");

async function audit(session: PortalSession, action: string, detail?: Record<string, string>) {
  await auditPortal({ actorUserId: session.userId, actorRole: session.role, action, entityType: "User", entityId: session.userId, detail });
}

/** The error to show, or null when the code was right. */
async function refusal(session: PortalSession, code: string): Promise<string | null> {
  const result = await checkSecondStep(prisma, { userId: session.userId, code });
  if (result.ok) return null;
  await audit(session, "admin.authenticator.code_refused", { reason: result.reason });
  return result.reason === "locked" ? TOO_MANY_CODES : CODE_REFUSED;
}

export interface RecoveryCodesState {
  codes?: string[];
  error?: string;
}

export async function newRecoveryCodes(_prev: RecoveryCodesState, form: FormData): Promise<RecoveryCodesState> {
  const session = await sessionFor("admin");
  if (!session) return { error: NOT_SIGNED_IN };
  const error = await refusal(session, typedCode(form));
  if (error) return { error };
  const codes = await renewRecoveryCodes(prisma, session.userId);
  await audit(session, "admin.authenticator.recovery_codes_renewed");
  revalidatePath(page);
  return { codes };
}

export interface ChangePhoneState {
  setUp?: AppSetUp;
  done?: boolean;
  error?: string;
}

/** `prove` with the present app or a recovery code, then `confirm` with a code from the new one. */
export async function changePhone(_prev: ChangePhoneState, form: FormData): Promise<ChangePhoneState> {
  const session = await sessionFor("admin");
  if (!session) return { error: NOT_SIGNED_IN };
  const code = typedCode(form);

  if (form.get("intent") !== "confirm") {
    const error = await refusal(session, code);
    if (error) return { error };
    const { phone } = await prisma.user.findUniqueOrThrow({ where: { id: session.userId }, select: { phone: true } });
    const secret = newTotpSecret();
    await giveTicket({ purpose: "replace", userId: session.userId, tokenVersion: session.tokenVersion, secret });
    return { setUp: drawSetUp(secret, phone) };
  }

  const ticket = await readTicket("replace");
  const admin = ticket && (await ticketAdmin(ticket));
  if (!ticket || !admin || admin.id !== session.userId) {
    return { error: "That took longer than 10 minutes. Show a code from your present app again." };
  }
  const secret = ticketSecret(ticket);
  const { ok } = await replaceAuthenticator(prisma, { userId: admin.id, secret, code });
  if (!ok) return { setUp: drawSetUp(secret, admin.phone), error: SET_UP_REFUSED };
  await dropTicket();
  await audit(session, "admin.authenticator.replaced");
  revalidatePath(page);
  return { done: true };
}
