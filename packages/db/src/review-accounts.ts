import { randomBytes } from "node:crypto";
import { recordAuditStrict } from "./audit";
import { maskPhone } from "./phone";
import { signOutEverywhereIn } from "./refresh";
import { normaliseReviewPhone, REVIEW_PREFIX } from "./review";
import type { PrismaClient } from "./generated/prisma/index";

/**
 * Makes the two accounts Google's reviewers use, or closes them (ADR 0022, threat model RV-5).
 *
 * A job for a person to run as the schema's owner, like the first admin: a review driver has to
 * be approved with an approved vehicle, and no route may do that. It is safe to run again; it
 * repairs what a reviewer changed. A review account whose number is not in the list is closed
 * and signed out, so new numbers retire the old ones and "off" retires them all.
 *
 * The code is not known here. It lives only in the API's `REVIEW_SIGN_IN`.
 */

type Db = Pick<PrismaClient, "$transaction">;

export type ReviewAccountsResult =
  | { ok: true; open: string[]; closed: number }
  | { ok: false; error: string };

/** `numbers` is "customer/driver", or "off". A slash, because gcloud splits a setting at a comma. */
export async function setReviewAccounts(db: Db, numbers: string): Promise<ReviewAccountsResult> {
  const off = numbers.trim().toLowerCase() === "off";
  const typed = off ? [] : numbers.split(/[,/]/);
  const phones = typed.map(normaliseReviewPhone);
  const [customer, driver] = phones;
  if (!off && (phones.length !== 2 || !customer || !driver || customer === driver)) {
    return { ok: false, error: 'Give two different numbers of the form 099 and six digits, "customer/driver", or "off".' };
  }
  const open = [customer, driver].filter((p): p is string => Boolean(p));

  return db.$transaction(async (tx): Promise<ReviewAccountsResult> => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('ride.review_accounts'))`;

    const retired = await tx.user.findMany({
      where: { phone: { startsWith: REVIEW_PREFIX, notIn: open }, isActive: true },
      select: { id: true },
    });
    for (const { id } of retired) {
      await tx.user.update({ where: { id }, data: { isActive: false }, select: { id: true } });
      await tx.driver.updateMany({ where: { userId: id }, data: { isOnline: false, isApproved: false } });
      await signOutEverywhereIn(tx, id);
    }

    if (customer && driver) {
      const person = { isActive: true, isVerified: true };
      await tx.user.upsert({
        where: { phone: customer },
        create: { phone: customer, name: "Google Reviewer", role: "CUSTOMER", ...person },
        update: { role: "CUSTOMER", ...person },
        select: { id: true },
      });
      const { id: userId } = await tx.user.upsert({
        where: { phone: driver },
        create: { phone: driver, name: "Google Review Driver", role: "DRIVER", ...person },
        update: { role: "DRIVER", ...person },
        select: { id: true },
      });
      // Unique columns, so a retired driver's rows must not stand in a new one's way.
      const mark = `DEMO-REVIEW-${randomBytes(3).toString("hex").toUpperCase()}`;
      const { id: driverId } = await tx.driver.upsert({
        where: { userId },
        create: { userId, licenseNumber: mark, isApproved: true },
        update: { isApproved: true },
        select: { id: true },
      });
      await tx.vehicle.upsert({
        where: { driverId },
        create: { driverId, type: "SEDAN", make: "Demo", model: "Review car", year: 2020, color: "White", licensePlate: mark, isApproved: true },
        update: { isApproved: true },
        select: { id: true },
      });
    }

    await recordAuditStrict(tx, {
      actorUserId: null,
      actorRole: "system",
      action: open.length ? "review.accounts.open" : "review.accounts.close",
      entityType: "User",
      entityId: null,
      detail: { channel: "job", open: open.map(maskPhone), closed: retired.length },
    });
    return { ok: true, open: open.map(maskPhone), closed: retired.length };
  });
}
