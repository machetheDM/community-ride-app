"use server";

import { revalidatePath } from "next/cache";
import { recordAuditStrict } from "@ride/db";
import { approveMember, recordMemberPayment, registerMember } from "@ride/db/members";
import { raiseAdminFees } from "@ride/db/membership";
import { prisma } from "./prisma";
import { sessionWith } from "./session";
import { requestIp } from "./audit";
import type { FormState } from "./event-actions";
import {
  parseFeeScheduleForm,
  parseMemberIdForm,
  parseMemberPaymentForm,
  parsePromotionForm,
  parseRaiseForm,
  parseRegisterMemberForm,
} from "./member-forms";

/**
 * The owner's console actions (backlog R6, ADR 0015). Every export is a public
 * POST endpoint, so each one checks its capability from the database session
 * (`sessionWith`), parses its form, and leaves the work and its audit row to
 * `@ride/db/members` and `@ride/db/membership`, which the integration suite runs
 * as `ride_portal`.
 */

const NOT_ALLOWED: FormState = { error: "Not authenticated" };

function refresh() {
  for (const path of ["/dashboard/members", "/dashboard/fees", "/dashboard/owner", "/dashboard/operators"]) revalidatePath(path);
}

export async function registerMemberAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await sessionWith("members.register");
  if (!session) return NOT_ALLOWED;
  const parsed = parseRegisterMemberForm(Object.fromEntries(formData));
  if (!parsed.ok) return { errors: parsed.errors };
  const result = await registerMember(prisma, parsed.value, { userId: session.userId, role: session.role }, await requestIp());
  if (!result.ok) return { error: result.error };
  refresh();
  return { ok: true, id: result.value.userId };
}

export async function approveMemberAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await sessionWith("members.approve");
  if (!session) return NOT_ALLOWED;
  const parsed = parseMemberIdForm(Object.fromEntries(formData));
  if (!parsed.ok) return { errors: parsed.errors };
  const result = await approveMember(prisma, parsed.value.userId, { userId: session.userId, role: session.role }, { ip: await requestIp() });
  if (!result.ok) return { error: result.error };
  refresh();
  return { ok: true, id: result.value.userId };
}

export async function recordMemberPaymentAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await sessionWith("fees.record");
  if (!session) return NOT_ALLOWED;
  const parsed = parseMemberPaymentForm(Object.fromEntries(formData));
  if (!parsed.ok) return { errors: parsed.errors };
  const result = await recordMemberPayment(prisma, parsed.value, { userId: session.userId, role: session.role }, await requestIp());
  if (!result.ok) return { error: result.error };
  refresh();
  return { ok: true };
}

/** A new version of the normal plan; the old ones stay, so history is kept. */
export async function saveFeeScheduleAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await sessionWith("fees.configure");
  if (!session) return NOT_ALLOWED;
  const parsed = parseFeeScheduleForm(Object.fromEntries(formData));
  if (!parsed.ok) return { errors: parsed.errors };
  const { joiningFee, adminFeeMonthly, effectiveFrom, note, plan } = parsed.value;
  const ip = await requestIp();
  const id = await prisma.$transaction(async (tx) => {
    const row = await tx.feeSchedule.create({
      data: { joiningFee: joiningFee.toFixed(2), adminFeeMonthly: adminFeeMonthly.toFixed(2), effectiveFrom, note, plan, createdById: session.userId },
      select: { id: true },
    });
    await recordAuditStrict(tx, {
      actorUserId: session.userId,
      actorRole: session.role,
      action: "membership.fee_schedule.create",
      entityType: "FeeSchedule",
      entityId: row.id,
      ip,
      detail: { channel: "portal", plan, joiningFee, adminFeeMonthly, effectiveFrom: effectiveFrom.toISOString(), note },
    });
    return row.id;
  });
  refresh();
  return { ok: true, id };
}

/**
 * Creates an offer, or changes one. A change is audited with the values before
 * and after, and never reaches a member already approved: their terms were
 * copied to their Membership.
 */
export async function savePromotionAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await sessionWith("fees.configure");
  if (!session) return NOT_ALLOWED;
  const parsed = parsePromotionForm(Object.fromEntries(formData));
  if (!parsed.ok) return { errors: parsed.errors };
  const { promotionId, ...fields } = parsed.value;
  const data = { ...fields, joiningFee: fields.joiningFee.toFixed(2) };
  const ip = await requestIp();
  const after = { ...fields, startsAt: fields.startsAt.toISOString(), endsAt: fields.endsAt.toISOString() };
  const id = await prisma.$transaction(async (tx) => {
    if (promotionId) {
      const before = await tx.promotion.findUnique({ where: { id: promotionId } });
      if (!before) return null;
      await tx.promotion.update({ where: { id: promotionId }, data, select: { id: true } });
      await recordAuditStrict(tx, {
        actorUserId: session.userId,
        actorRole: session.role,
        action: "membership.promotion.update",
        entityType: "Promotion",
        entityId: promotionId,
        ip,
        detail: {
          channel: "portal",
          before: {
            name: before.name,
            joiningFee: Number(before.joiningFee),
            freeAdminMonths: before.freeAdminMonths,
            startsAt: before.startsAt.toISOString(),
            endsAt: before.endsAt.toISOString(),
          },
          after,
        },
      });
      return promotionId;
    }
    const row = await tx.promotion.create({ data: { ...data, createdById: session.userId }, select: { id: true } });
    await recordAuditStrict(tx, {
      actorUserId: session.userId,
      actorRole: session.role,
      action: "membership.promotion.create",
      entityType: "Promotion",
      entityId: row.id,
      ip,
      detail: { channel: "portal", after },
    });
    return row.id;
  });
  if (!id) return { error: "That offer no longer exists" };
  refresh();
  return { ok: true, id };
}

/**
 * Raises a month's administration fees now. The monthly schedule for this is
 * PLANNED; until it exists the owner presses this once a month. Running it twice
 * raises nothing new (the ledger's unique key).
 */
export async function raiseAdminFeesAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await sessionWith("fees.raise");
  if (!session) return NOT_ALLOWED;
  const parsed = parseRaiseForm(Object.fromEntries(formData));
  if (!parsed.ok) return { errors: parsed.errors };
  const ip = await requestIp();
  const result = await prisma.$transaction((tx) =>
    raiseAdminFees(tx, parsed.value.month, { actor: { userId: session.userId, role: session.role }, ip })
  );
  refresh();
  return { ok: true, id: `${result.raised} raised, ${result.alreadyRaised} already raised, ${result.free} in free months, ${result.inactive} did not work` };
}
