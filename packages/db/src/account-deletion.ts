import { recordAuditStrict } from "./audit";
import type { PrismaClient } from "./generated/prisma/index";

/**
 * Account deletion (`@ride/db/account-deletion`; ADR 0019).
 *
 * The erasing itself is `ride.delete_account` (migration 9o_delete_account), one transaction
 * that does everything or nothing. This module calls it, writes the audit row in the same
 * transaction, and holds the words: why a deletion must wait, what goes and what stays. The
 * apps, the deletion page and the privacy policy all print these lists, so they cannot
 * promise different things.
 */

export const DELETION_BLOCKS = [
  "NOT_FOUND",
  "RIDE_OPEN",
  "ORDER_OPEN",
  "DELIVERY_OPEN",
  "TRIP_OPEN",
  "ERRAND_OPEN",
  "FEES_OWED",
  "TEAM_REVIEW",
] as const;
export type DeletionBlock = (typeof DELETION_BLOCKS)[number];

/** What the person reads. TEAM_REVIEW never says why: it must not tell anyone they were reported. */
export const BLOCK_TEXT: Record<DeletionBlock, string> = {
  NOT_FOUND: "There is no Kasi Move account with this number.",
  RIDE_OPEN: "You have a ride under way. Finish or cancel it first.",
  ORDER_OPEN: "You have an order on its way. Wait for it, or cancel it first.",
  DELIVERY_OPEN: "You have a delivery to finish first.",
  TRIP_OPEN: "You have an event trip coming up. Cancel it first, or wait until it is over.",
  ERRAND_OPEN: "You have a shopping list or pharmacy order that is not finished or not fully paid.",
  FEES_OWED: "You still owe fees. Pay them first, or ask our team about them.",
  TEAM_REVIEW: "Our team has to finish something on this account first. Send us a message and we will help you.",
};

/** What `ride.delete_account` erases. Keep in step with the migration. */
export const DELETED_ITEMS = [
  "Your name, phone number, email address and photo",
  "Your addresses, the notes you typed, and the routes of your rides and deliveries",
  "Your shopping lists, pharmacy orders, their messages, till slips and prescription photos",
  "Your messages to our help team, your notifications, and your reminders and suggestions",
  "The list of people you blocked, and what you wrote in a report about a pharmacy order",
  "If you drive, deliver or shop for others: your ID number, licence, papers, number plate, bank account and the times you were online",
] as const;

/** What stays, and why. The retention periods are the owner's to confirm (ADR 0019). */
export const KEPT_ITEMS = [
  "That a ride, order or delivery took place: the date, the price, the shop and what was bought from it, and the area to about a kilometre, without your name or number",
  "Fees owed and paid by drivers, riders and Errand Agents, as financial records, without a name",
  "Reports about safety, and the route of a ride that was reported, because they protect other people",
  "Usage statistics for up to 400 days, under a code in place of your identity: the time, the price and the area to about a kilometre",
  "Which version of our terms you accepted, and when, without your name or number",
  "Our security log of what was done and when, which holds internet addresses but no name or full phone number",
] as const;

/** What leaves on its own, a little later. `prune.ts` and `infra/gcp/database.tf`; Cloud Logging's default 30 days. */
export const LEAVES_LATER = [
  "Your number stays with our sign-in codes for about two days, to stop misuse, and is then deleted",
  "Our server logs, which hold internet addresses, are deleted after 30 days",
  "Our database backups are replaced within about 15 days, and your details leave them then",
] as const;

type Db = Pick<PrismaClient, "$transaction" | "$queryRaw">;

/** What must be finished before this account can be deleted; empty means it can. */
export async function deletionBlocks(db: Pick<PrismaClient, "$queryRaw">, userId: string): Promise<DeletionBlock[]> {
  const rows = await db.$queryRaw<{ blocks: DeletionBlock[] }[]>`SELECT ride.account_deletion_blocks(${userId}) AS blocks`;
  return rows[0].blocks;
}

export type DeletionResult = { deleted: true; photoKeys: string[] } | { deleted: false; blocks: DeletionBlock[] };

/**
 * Deletes one person's account. The caller has already proved, with a fresh code, that the
 * phone is theirs. The files behind `photoKeys` are the caller's to remove.
 */
export async function deleteAccount(
  db: Db,
  user: { id: string; role: string },
  from: { channel: "app" | "web"; ip?: string }
): Promise<DeletionResult> {
  return db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ result: { deleted: boolean; blocks: DeletionBlock[]; photoKeys: string[] } }[]>`
      SELECT ride.delete_account(${user.id}) AS result`;
    const { deleted, blocks, photoKeys } = rows[0].result;
    if (!deleted) return { deleted: false, blocks };
    // In the transaction: an account is never gone without a record that its owner asked.
    await recordAuditStrict(tx, {
      actorUserId: user.id,
      actorRole: user.role,
      action: "account.delete",
      entityType: "User",
      entityId: user.id,
      ip: from.ip,
      detail: { channel: from.channel, photos: photoKeys.length },
    });
    return { deleted: true, photoKeys };
  });
}
