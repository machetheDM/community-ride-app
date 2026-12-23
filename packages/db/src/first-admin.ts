import { recordAuditStrict } from "./audit";
import { maskPhone, normaliseSaMobile } from "./phone";
import { signOutEverywhereIn } from "./refresh";
import type { PrismaClient } from "./generated/prisma/index";

/**
 * The first admin of a new database (docs/deploy.md step 8a, threat model OC-6).
 *
 * No screen or route makes an admin, on purpose: `ride_portal` may not insert a
 * user, and `ride.register_member_user` refuses the role (ADR 0015, OC-1). A new database therefore has nobody who can sign in to the
 * portal. This is the one way in: run once, by a person, as the schema's owner.
 *
 * It is not a way to add a second admin. While an admin exists it refuses, with
 * one exception: an admin this job made who has never done anything can have
 * their number corrected, because a mistyped number would otherwise lock the
 * owner out and hand the portal to whoever holds that number.
 */

type Db = Pick<PrismaClient, "$transaction">;

export const FIRST_ADMIN_ACTIONS = {
  created: "admin.first.create",
  promoted: "admin.first.promote",
  corrected: "admin.first.correct",
} as const;

export type FirstAdminOutcome = keyof typeof FIRST_ADMIN_ACTIONS | "unchanged";

export type FirstAdminResult =
  | { ok: true; outcome: FirstAdminOutcome; userId: string; phone: string }
  | { ok: false; error: string };

export async function setFirstAdmin(db: Db, input: { phone: string; name: string }): Promise<FirstAdminResult> {
  const phone = normaliseSaMobile(input.phone);
  if (!phone) return { ok: false, error: "The number is not a South African mobile number (+27 and nine digits)." };
  const name = input.name.trim();
  if (name.length < 2 || name.length > 100) return { ok: false, error: "Give a name of 2 to 100 characters." };

  return db.$transaction(async (tx): Promise<FirstAdminResult> => {
    // Two runs at once must not each see an empty table and both make an admin.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('ride.first_admin'))`;

    const done = async (outcome: keyof typeof FIRST_ADMIN_ACTIONS, userId: string): Promise<FirstAdminResult> => {
      await recordAuditStrict(tx, {
        actorUserId: null,
        actorRole: "system",
        action: FIRST_ADMIN_ACTIONS[outcome],
        entityType: "User",
        entityId: userId,
        detail: { channel: "job", phone: maskPhone(phone) },
      });
      return { ok: true, outcome, userId, phone: maskPhone(phone) };
    };

    // Inactive admins count: a suspended admin is not a reason to make another here.
    const admins = await tx.user.findMany({ where: { role: "ADMIN" }, select: { id: true, phone: true }, take: 2 });
    const holder = await tx.user.findUnique({ where: { phone }, select: { id: true, role: true, isActive: true } });

    if (admins.length > 0) {
      const [admin] = admins;
      if (admins.some((a) => a.phone === phone)) {
        return { ok: true, outcome: "unchanged", userId: holder!.id, phone: maskPhone(phone) };
      }
      const refused: FirstAdminResult = { ok: false, error: "This database already has an admin. This job makes the first one only." };
      if (admins.length > 1 || holder) return refused;
      const madeHere = await tx.auditLog.count({
        where: { entityId: admin.id, action: { in: [FIRST_ADMIN_ACTIONS.created, FIRST_ADMIN_ACTIONS.corrected] } },
      });
      const acted = await tx.auditLog.count({ where: { actorUserId: admin.id } });
      const sessions = await tx.refreshTokenFamily.count({ where: { userId: admin.id } });
      if (madeHere === 0 || acted > 0 || sessions > 0) return refused;
      await tx.user.update({ where: { id: admin.id }, data: { phone, name }, select: { id: true } });
      // Any code already sent to the wrong number is for a number with no account now.
      await signOutEverywhereIn(tx, admin.id);
      return done("corrected", admin.id);
    }

    if (holder) {
      // The owner may have signed in to the customer app first, which makes a customer.
      if (holder.role !== "CUSTOMER" || !holder.isActive) {
        return { ok: false, error: "That number belongs to an account that is suspended or is not a customer's. Nothing was changed." };
      }
      await tx.user.update({ where: { id: holder.id }, data: { role: "ADMIN", name }, select: { id: true } });
      // Sessions opened as a customer must not go on as an admin's.
      await signOutEverywhereIn(tx, holder.id);
      return done("promoted", holder.id);
    }

    const created = await tx.user.create({ data: { phone, name, role: "ADMIN" }, select: { id: true } });
    return done("created", created.id);
  });
}
