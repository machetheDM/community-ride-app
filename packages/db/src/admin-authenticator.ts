import { createHash, randomBytes } from "node:crypto";
import { recordAuditStrict } from "./audit";
import { decryptField, encryptField } from "./crypto";
import { signOutEverywhereIn } from "./refresh";
import { base32Encode, matchTotp } from "./totp";
import type { PrismaClient } from "./generated/prisma/index";

/**
 * An admin's second step at the portal: an authenticator app (ADR 0023, threat model OC-9).
 *
 * The SMS code proves someone can read the admin's texts, which a stolen or swapped SIM, or the
 * SMS gateway's own message list, also lets them do. The app's code never travels by SMS.
 *
 * - **A row means it is set up.** A secret not yet confirmed is never stored here: it stays with
 *   the browser that is setting it up (`signPortalTicket`), so a stranger's half-finished
 *   set-up can never become the owner's.
 * - **The API holds no right on the table** (migration `9t_admin_authenticator`). The secret is
 *   encrypted as well, so a copy of the database alone gives nothing away.
 * - **Five wrong answers** in fifteen minutes, app codes and recovery codes together, and even
 *   the right one is refused until the time has passed.
 * - **Each code works once**, a recovery code for good and an app's code for its 30 seconds.
 */

type Db = Pick<PrismaClient, "adminAuthenticator">;

export const SECOND_STEP_FAILURES = 5;
export const SECOND_STEP_WINDOW_MS = 15 * 60_000;
export const RECOVERY_CODES = 8;
/** 80 random bits, so a stolen hash cannot be worked back by trying them all. */
const RECOVERY_BYTES = 10;

/** However it was written down: base32 has no 0, 1 or 8, so each can only be the letter it looks like. */
const tidyRecoveryCode = (typed: string) =>
  typed.toUpperCase().replace(/0/g, "O").replace(/1/g, "I").replace(/8/g, "B").replace(/[^A-Z2-7]/g, "");

/** Tied to its owner, so a hash copied to another admin's row opens nothing. */
const hashRecoveryCode = (userId: string, code: string) =>
  createHash("sha256").update(`admin-recovery-code:${userId}:${tidyRecoveryCode(code)}`).digest("hex");

function newRecoveryCodes(userId: string): { codes: string[]; hashes: string[] } {
  const codes = Array.from({ length: RECOVERY_CODES }, () =>
    base32Encode(randomBytes(RECOVERY_BYTES)).match(/.{4}/g)!.join("-")
  );
  return { codes, hashes: codes.map((code) => hashRecoveryCode(userId, code)) };
}

export async function hasAuthenticator(db: Db, userId: string): Promise<boolean> {
  return (await db.adminAuthenticator.findUnique({ where: { userId }, select: { userId: true } })) !== null;
}

export type SetUpResult = { ok: true; recoveryCodes: string[] } | { ok: false; reason: "wrong_code" | "already_set_up" };

/**
 * Stores a secret once the person has shown, with a code from it, that their app holds it.
 * Never replaces one: whoever reads the admin's texts must not be able to set up their own app
 * over the admin's. Changing it asks for the present one first (`replaceAuthenticator`).
 */
export async function setUpAuthenticator(
  db: Db,
  input: { userId: string; secret: string; code: string; now?: Date }
): Promise<SetUpResult> {
  const now = input.now ?? new Date();
  const step = matchTotp(input.secret, input.code, now.getTime());
  if (step === null) return { ok: false, reason: "wrong_code" };
  const { codes, hashes } = newRecoveryCodes(input.userId);
  const { count } = await db.adminAuthenticator.createMany({
    data: {
      userId: input.userId,
      secretEnc: encryptField(input.secret),
      lastUsedStep: step,
      recoveryHashes: hashes,
      windowStartedAt: now,
      setUpAt: now,
    },
    skipDuplicates: true,
  });
  return count === 1 ? { ok: true, recoveryCodes: codes } : { ok: false, reason: "already_set_up" };
}

export type SecondStepResult =
  | { ok: true; used: "authenticator" | "recovery_code"; recoveryCodesLeft: number }
  | { ok: false; reason: "wrong_code" | "used_code" | "locked" | "not_set_up" };

/**
 * Checks a code from the app, or a recovery code. The reasons are for the audit trail; a screen
 * says one thing for a wrong and a used code.
 */
export async function checkSecondStep(
  db: Db,
  input: { userId: string; code: string; now?: Date }
): Promise<SecondStepResult> {
  const { userId } = input;
  const now = input.now ?? new Date();

  // Take one of the five tries before comparing, each step a single conditional statement: a
  // count read first and written after would let parallel guesses all pass it.
  await db.adminAuthenticator.updateMany({
    where: { userId, windowStartedAt: { lte: new Date(now.getTime() - SECOND_STEP_WINDOW_MS) } },
    data: { failures: 0, windowStartedAt: now },
  });
  const taken = await db.adminAuthenticator.updateMany({
    where: { userId, failures: { lt: SECOND_STEP_FAILURES } },
    data: { failures: { increment: 1 } },
  });
  const row = await db.adminAuthenticator.findUnique({
    where: { userId },
    select: { secretEnc: true, lastUsedStep: true, recoveryHashes: true },
  });
  if (!row) return { ok: false, reason: "not_set_up" };
  if (taken.count !== 1) return { ok: false, reason: "locked" };

  const typed = input.code.replace(/\s+/g, "");
  if (/^\d{6}$/.test(typed)) {
    const step = matchTotp(decryptField(row.secretEnc), typed, now.getTime());
    if (step === null) return { ok: false, reason: "wrong_code" };
    // Conditional on the step not being spent: two people with one code cannot both pass.
    const spent = await db.adminAuthenticator.updateMany({
      where: { userId, secretEnc: row.secretEnc, lastUsedStep: { lt: step } },
      data: { lastUsedStep: step, failures: 0 },
    });
    if (spent.count !== 1) return { ok: false, reason: "used_code" };
    return { ok: true, used: "authenticator", recoveryCodesLeft: row.recoveryHashes.length };
  }

  const hash = hashRecoveryCode(userId, typed);
  if (!row.recoveryHashes.includes(hash)) return { ok: false, reason: "wrong_code" };
  const left = row.recoveryHashes.filter((h) => h !== hash);
  // Conditional on the list just read, so one recovery code cannot be spent twice at once.
  const spent = await db.adminAuthenticator.updateMany({
    where: { userId, recoveryHashes: { equals: row.recoveryHashes } },
    data: { recoveryHashes: left, failures: 0 },
  });
  if (spent.count !== 1) return { ok: false, reason: "used_code" };
  return { ok: true, used: "recovery_code", recoveryCodesLeft: left.length };
}

/**
 * Moves an admin to another phone's app. Call it only for a request that `checkSecondStep` has just
 * allowed: that is what stops a borrowed, signed-in browser from changing the lock.
 */
export async function replaceAuthenticator(
  db: Db,
  input: { userId: string; secret: string; code: string; now?: Date }
): Promise<{ ok: boolean }> {
  const now = input.now ?? new Date();
  const step = matchTotp(input.secret, input.code, now.getTime());
  if (step === null) return { ok: false };
  const { count } = await db.adminAuthenticator.updateMany({
    where: { userId: input.userId },
    data: { secretEnc: encryptField(input.secret), lastUsedStep: step, failures: 0, setUpAt: now },
  });
  return { ok: count === 1 };
}

/** Eight new recovery codes; every earlier one stops working. The same rule as `replaceAuthenticator`. */
export async function renewRecoveryCodes(db: Db, userId: string): Promise<string[]> {
  const { codes, hashes } = newRecoveryCodes(userId);
  const { count } = await db.adminAuthenticator.updateMany({ where: { userId }, data: { recoveryHashes: hashes } });
  if (count !== 1) throw new Error("No authenticator is set up for this admin");
  return codes;
}

export type ResetResult = { ok: true; userId: string } | { ok: false; error: string };

/**
 * For an admin who has lost both the phone and the recovery codes (docs/deploy.md step 8b). Run
 * by the owner as the schema's owner, never by the portal: no app role may delete the row. The
 * next sign-in sets up a new app after the SMS code alone, so it is to be done at once.
 *
 * The number's last four digits name the admin, so the whole number is not kept in the run's
 * settings. It refuses unless they name exactly one.
 */
export async function resetAuthenticator(db: Pick<PrismaClient, "$transaction">, phoneLast4: string): Promise<ResetResult> {
  if (!/^\d{4}$/.test(phoneLast4)) return { ok: false, error: "Give the last four digits of the admin's number." };
  return db.$transaction(async (tx): Promise<ResetResult> => {
    const admins = await tx.user.findMany({
      where: { role: "ADMIN", phone: { endsWith: phoneLast4 } },
      select: { id: true },
      take: 2,
    });
    if (admins.length !== 1) return { ok: false, error: "Those digits do not name exactly one admin. Nothing was changed." };
    const [{ id }] = admins;
    const { count } = await tx.adminAuthenticator.deleteMany({ where: { userId: id } });
    if (count === 0) return { ok: false, error: "That admin has no authenticator app set up. Nothing was changed." };
    await signOutEverywhereIn(tx, id);
    await recordAuditStrict(tx, {
      actorUserId: null,
      actorRole: "system",
      action: "admin.authenticator.reset",
      entityType: "User",
      entityId: id,
      detail: { channel: "job" },
    });
    return { ok: true, userId: id };
  });
}
