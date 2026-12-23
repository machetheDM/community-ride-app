import type { Prisma } from "./generated/prisma/index";

/**
 * Blocks between two people (ADR 0021, threat model MS-3 to MS-6). A block works both ways
 * whoever made it: the two are not matched again and cannot write to or call each other. A
 * running job goes on by its buttons. Event trips are never matched by blocks: one passenger
 * could otherwise keep an operator off a whole trip.
 */

type Db = Pick<Prisma.TransactionClient, "userBlock">;

/** Everyone `userId` has blocked or been blocked by. */
export async function blockedWith(db: Db, userId: string): Promise<string[]> {
  const rows = await db.userBlock.findMany({
    where: { endedAt: null, OR: [{ blockerUserId: userId }, { blockedUserId: userId }] },
    select: { blockerUserId: true, blockedUserId: true },
  });
  return [...new Set(rows.map((r) => (r.blockerUserId === userId ? r.blockedUserId : r.blockerUserId)))];
}

/** Whether either has blocked the other. */
export async function isBlockedPair(db: Db, a: string | null | undefined, b: string | null | undefined): Promise<boolean> {
  if (!a || !b) return false;
  const count = await db.userBlock.count({
    where: { endedAt: null, OR: [{ blockerUserId: a, blockedUserId: b }, { blockerUserId: b, blockedUserId: a }] },
  });
  return count > 0;
}
