import { recordAuditStrict } from "./audit";
import type { Prisma, PrismaClient } from "./generated/prisma/index";

/**
 * The terms of use a person accepts before they write anything another person reads (ADR 0021;
 * Google Play's user generated content policy). The words are on `/terms`
 * (apps/api/src/lib/terms.ts), kept in git; a test there ties them to this version, so new words
 * mean a new version, and a new version asks everyone again.
 */

/** Change it with the words. An approved text gets a version of its own. */
export const TERMS_VERSION = "2026-12-23-draft";
/** True until the owner and an attorney have approved the words. The page and the apps say so. */
export const TERMS_DRAFT = true;

export type TermsApp = "customer" | "driver" | "portal";

type Db = Pick<Prisma.TransactionClient, "termsAcceptance">;

export async function hasAcceptedTerms(db: Db, userId: string): Promise<boolean> {
  return (await db.termsAcceptance.count({ where: { userId, version: TERMS_VERSION } })) > 0;
}

/** Whether they accepted any version. If so, new terms may wait until a running job is finished. */
export async function hasAcceptedAnyTerms(db: Db, userId: string): Promise<boolean> {
  return (await db.termsAcceptance.count({ where: { userId } })) > 0;
}

/**
 * Records that `actor` accepted the current version. The caller sends the version it showed: a
 * phone still holding older words is refused, never recorded as having agreed to new ones.
 * Accepting twice changes nothing.
 */
export async function acceptTerms(
  db: Pick<PrismaClient, "$transaction">,
  actor: { userId: string; role: string },
  version: string,
  app: TermsApp
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (version !== TERMS_VERSION) return { ok: false, error: "The terms have changed. Open them again before you agree." };
  await db.$transaction(async (tx) => {
    const { count } = await tx.termsAcceptance.createMany({ data: [{ userId: actor.userId, version, app }], skipDuplicates: true });
    if (count === 0) return;
    await recordAuditStrict(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "terms.accept",
      entityType: "User",
      entityId: actor.userId,
      detail: { version, app },
    });
  });
  return { ok: true };
}
