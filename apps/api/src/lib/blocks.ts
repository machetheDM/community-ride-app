import { recordAuditStrict, type Prisma } from "@ride/db";
import { isBlockedPair } from "@ride/db/blocks";
import { prisma } from "@/lib/prisma";
import { auditRefusals } from "@/lib/actor";
import { ConcealedRecordError, ConflictError } from "@/lib/errors";
import { otherPerson, type JobKind, type PersonOnJob } from "@/lib/job-people";
import { firstName, type Viewer } from "@/lib/policy";

/**
 * Blocking someone from a job (ADR 0021, threat model MS-3 to MS-6). What a block does is in
 * `@ride/db/blocks`; this makes one, lists the caller's own and ends one. The person blocked is
 * never told, here or anywhere: there is no push, and no view carries it.
 */

/** Said to a customer who tries to reach the pharmacy they blocked. */
export const PHARMACY_BLOCKED = "You blocked the pharmacy. Unblock it in Profile, under Blocked people, to order or write to it.";

const blockSelect = {
  id: true,
  about: true,
  createdAt: true,
  blocked: {
    select: {
      name: true,
      merchantProfile: { select: { stores: { where: { isPharmacy: true }, select: { name: true }, take: 1 } } },
    },
  },
} satisfies Prisma.UserBlockSelect;

function present(b: Prisma.UserBlockGetPayload<{ select: typeof blockSelect }>) {
  const name = b.about === "PHARMACY" ? (b.blocked.merchantProfile?.stores[0]?.name ?? "The pharmacy") : firstName(b.blocked.name);
  return { id: b.id, about: b.about, name, createdAt: b.createdAt };
}

export async function myBlocks(userId: string) {
  const rows = await prisma.userBlock.findMany({
    where: { blockerUserId: userId, endedAt: null },
    orderBy: { createdAt: "desc" },
    select: blockSelect,
  });
  return rows.map(present);
}

/**
 * Blocks the other person on a job. Blocking someone twice answers with the block that stands. A
 * question an Errand Agent has waiting is withdrawn, or the list could not go on: the item goes
 * back to found or not found.
 */
export async function blockPerson(viewer: Viewer, job: JobKind, id: string, who: PersonOnJob | undefined) {
  return auditRefusals(viewer, { action: "block.create", entityType: "UserBlock", entityId: id, detail: { job } }, async () => {
    const other = await otherPerson(viewer, job, id, who);
    // A shop is not matched to anyone, so there is nothing for a block to stop: order elsewhere, or report it.
    if (other.about === "STORE") throw new ConflictError("A shop cannot be blocked. You can report it instead.");
    if (other.userId === viewer.userId) throw new ConflictError("You cannot block yourself");

    try {
      return await prisma.$transaction(async (tx) => {
        // Lock the open lists between the two first, as a question does: it cannot slip in beside the block.
        await tx.$queryRaw`
          SELECT id FROM "ride"."Errand"
           WHERE "kind" = 'SHOPPER' AND "status" = 'DEPOSIT_CONFIRMED'
             AND (("customerId" = ${viewer.userId} AND "payeeUserId" = ${other.userId})
               OR ("customerId" = ${other.userId} AND "payeeUserId" = ${viewer.userId}))
           ORDER BY id FOR UPDATE`;
        const made = await tx.userBlock.create({
          data: { blockerUserId: viewer.userId, blockedUserId: other.userId, about: other.about },
          select: blockSelect,
        });
        await tx.errandItem.updateMany({
          where: {
            status: "ASKED",
            errand: {
              kind: "SHOPPER",
              OR: [
                { customerId: viewer.userId, payeeUserId: other.userId },
                { customerId: other.userId, payeeUserId: viewer.userId },
              ],
            },
          },
          data: { status: "PENDING", question: null, answer: null },
        });
        await recordAuditStrict(tx, {
          actorUserId: viewer.userId,
          actorRole: viewer.role,
          action: "block.create",
          entityType: "UserBlock",
          entityId: made.id,
          detail: { about: other.about, blockedUserId: other.userId },
        });
        return present(made);
      });
    } catch (error) {
      if ((error as { code?: string }).code !== "P2002") throw error;
      const standing = await prisma.userBlock.findFirst({
        where: { blockerUserId: viewer.userId, blockedUserId: other.userId, endedAt: null },
        select: blockSelect,
      });
      if (!standing) throw new ConflictError("This changed while you were blocking them; try again");
      return present(standing);
    }
  });
}

/** Ends the caller's own block. Someone else's is a 404. */
export async function endBlock(viewer: Viewer, id: string): Promise<void> {
  await auditRefusals(viewer, { action: "block.end", entityType: "UserBlock", entityId: id }, () =>
    prisma.$transaction(async (tx) => {
      const ended = await tx.userBlock.updateMany({ where: { id, blockerUserId: viewer.userId, endedAt: null }, data: { endedAt: new Date() } });
      if (ended.count !== 1) throw new ConcealedRecordError("Block");
      await recordAuditStrict(tx, { actorUserId: viewer.userId, actorRole: viewer.role, action: "block.end", entityType: "UserBlock", entityId: id });
    })
  );
}

/** Whether the two people on a job may still call and write to each other. */
export async function mayContact(a: string | null | undefined, b: string | null | undefined): Promise<boolean> {
  return !(await isBlockedPair(prisma, a, b));
}
