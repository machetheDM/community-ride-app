import { randomInt } from "node:crypto";
import { recordAuditStrict } from "./audit";
import { isBlockedPair } from "./blocks";
import { decryptField, encryptField } from "./crypto";
import {
  PHARMACY_DECLINE_REASONS,
  depositCents,
  isErrandCloseReason,
  isOpenErrand,
  dispatchErrand,
  limitRefusal,
  payeeDetailsRefusal,
  rands,
  toCents,
  type PayeeDetails,
  type PharmacyDeclineReason,
} from "./errands";
import type { PrismaClient } from "./generated/prisma/index";
import { hasAcceptedTerms } from "./terms";

/**
 * The errand steps the API and the portal share (ADR 0017). Each is one transaction with a
 * conditional write on the state it expects, and an audit row; none moves money. The portal
 * runs them as `ride_portal`, the API as `ride_api`: the grants in migration 9k_errands are
 * what each needs, and no more.
 */

type Db = Pick<PrismaClient, "$transaction">;
export type StepResult<T = null> = { ok: true; value: T } | { ok: false; error: string };

/**
 * What the pharmacist hears when this customer has blocked them (MS-4). The order goes on by its
 * buttons; if they have to speak first, they decline it.
 */
export const MESSAGES_CLOSED = "Messages and calls are closed on this order. You can still price it or decline it.";

const fail = (error: string): StepResult<never> => ({ ok: false, error });

export interface Actor {
  userId: string;
  role: string;
}

/** A new handover code, from the CSPRNG, encrypted; the customer's view decrypts it. */
export function newErrandHandoverCode(): string {
  return encryptField(randomInt(0, 10_000).toString().padStart(4, "0"));
}

/**
 * The payee confirms the deposit reached their own account. Only then may shopping or
 * preparing start (threat model ER-2).
 */
export async function confirmDeposit(db: Db, actor: Actor, errandId: string): Promise<StepResult> {
  return db.$transaction(async (tx) => {
    const moved = await tx.errand.updateMany({
      // `depositDue` is null while a line has no price: there is no deposit to have arrived.
      where: { id: errandId, payeeUserId: actor.userId, status: "ACCEPTED", depositDue: { gt: 0 } },
      data: { status: "DEPOSIT_CONFIRMED", depositConfirmedAt: new Date() },
    });
    if (moved.count !== 1) return fail("Only the payee can confirm a deposit, once, on an accepted errand with every item priced");
    await recordAuditStrict(tx, { actorUserId: actor.userId, actorRole: actor.role, action: "errand.deposit.confirm", entityType: "Errand", entityId: errandId });
    return { ok: true, value: null };
  });
}

/** The payee confirms the rest was paid. Recorded after delivery; nothing waits on it. */
export async function confirmBalance(db: Db, actor: Actor, errandId: string): Promise<StepResult> {
  return db.$transaction(async (tx) => {
    const moved = await tx.errand.updateMany({
      where: { id: errandId, payeeUserId: actor.userId, status: { in: ["PACKED", "DELIVERED"] }, balanceConfirmedAt: null },
      data: { balanceConfirmedAt: new Date() },
    });
    if (moved.count !== 1) return fail("Only the payee can confirm the rest, once, after packing");
    await recordAuditStrict(tx, { actorUserId: actor.userId, actorRole: actor.role, action: "errand.balance.confirm", entityType: "Errand", entityId: errandId });
    return { ok: true, value: null };
  });
}

// ─── The admin's step (portal) ────────────────────────────────

/**
 * An admin closes an errand that cannot finish: the payee went quiet, or the delivery failed
 * (Proposed, ADR 0017). The customer is free to send another, a rider holding the job is freed,
 * and nothing is owed to us. If the payee had confirmed a deposit, the errand records that they
 * are to return it: we never held the money, so nothing here refunds it or says it was refunded.
 */
export async function closeErrand(
  db: Db,
  actor: Actor,
  errandId: string,
  reason: string
): Promise<StepResult<{ depositReturnDue: boolean }>> {
  if (actor.role !== "ADMIN") return fail("Only an admin can close an errand");
  if (!isErrandCloseReason(reason)) return fail("Choose a reason");
  return db.$transaction(async (tx) => {
    const errand = await tx.errand.findUnique({
      where: { id: errandId },
      select: { status: true, customerId: true, payeeUserId: true, depositConfirmedAt: true },
    });
    if (!errand) return fail("No such errand");
    if (errand.customerId === actor.userId || errand.payeeUserId === actor.userId) return fail("You cannot close your own errand");
    if (!isOpenErrand(errand.status)) return fail("This errand is already finished");
    const depositReturnDue = errand.depositConfirmedAt !== null;
    const moved = await tx.errand.updateMany({
      where: { id: errandId, status: errand.status },
      data: { status: "CANCELLED", cancelledAt: new Date(), closeReason: reason, closedById: actor.userId, depositReturnDue, requestEnc: null },
    });
    if (moved.count !== 1) return fail("This errand changed while you were looking at it. Refresh and try again.");
    if (errand.status === "PACKED") await tx.$executeRaw`SELECT ride.close_errand_delivery(${errandId})`;
    await recordAuditStrict(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "errand.close",
      entityType: "Errand",
      entityId: errandId,
      detail: { from: errand.status, reason, depositReturnDue },
    });
    return { ok: true, value: { depositReturnDue } };
  });
}

// ─── The pharmacy's steps (portal) ────────────────────────────

/**
 * The pharmacist approves and prices an order (question 25: every order is approved before
 * dispatch, and the approval is audited). Approving states that the pharmacist applied the
 * exclusions (no Schedule 5, 6 or other controlled medicine, no cold-chain item): their
 * judgement, recorded, not a list we keep. A prescription order needs its script checked, and an
 * order whose pharmacist asked for a call needs the call recorded. The price must be within the
 * limit; the deposit is 50% rounded up to R10.
 */
export async function quotePharmacyErrand(
  db: Db,
  actor: Actor,
  errandId: string,
  goodsRands: number,
  approval: { exclusionsApplied: boolean } = { exclusionsApplied: false }
): Promise<StepResult> {
  if (!approval.exclusionsApplied) return fail("Confirm the order has no controlled or cold-chain medicine before approving");
  if (!Number.isFinite(goodsRands) || goodsRands <= 0) return fail("Enter the medicine's price");
  return db.$transaction(async (tx) => {
    const errand = await tx.errand.findFirst({
      where: { id: errandId, kind: "PHARMACY", payeeUserId: actor.userId },
      select: { status: true, needsPrescription: true, scriptCheckedAt: true, orderLimit: true, depositPercent: true, callRequiredAt: true, callDoneAt: true },
    });
    if (!errand) return fail("No such order");
    if (errand.needsPrescription && !errand.scriptCheckedAt) return fail("Check the prescription before pricing");
    if (errand.callRequiredAt && !errand.callDoneAt) return fail("Record the call with the customer before approving");
    // Pricing tells the customer to pay the deposit: there must be an account to pay it into.
    const account = await tx.payeeAccount.findUnique({ where: { userId: actor.userId }, select: { userId: true } });
    if (!account) return fail("Save your bank account first, so the customer can pay the deposit");
    const goods = Math.round(goodsRands * 100);
    const over = limitRefusal(goods, { orderLimitCents: toCents(errand.orderLimit) });
    if (over) return fail(over);
    const moved = await tx.errand.updateMany({
      where: { id: errandId, status: "REQUESTED" },
      data: {
        status: "ACCEPTED",
        acceptedAt: new Date(),
        goodsEstimate: rands(goods),
        depositDue: rands(depositCents(goods, errand.depositPercent)),
      },
    });
    if (moved.count !== 1) return fail("This order has already been priced");
    await recordAuditStrict(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "errand.pharmacy.approve",
      entityType: "Errand",
      entityId: errandId,
      detail: {
        goods: rands(goods),
        exclusionsApplied: true,
        scriptChecked: errand.needsPrescription,
        callDone: errand.callRequiredAt !== null,
      },
    });
    return { ok: true, value: null };
  });
}

/** The pharmacist asks to speak to the customer before approving (question 25). */
export async function requireCall(db: Db, actor: Actor, errandId: string): Promise<StepResult> {
  return db.$transaction(async (tx) => {
    const errand = await tx.errand.findFirst({ where: { id: errandId, kind: "PHARMACY", payeeUserId: actor.userId }, select: { customerId: true } });
    if (errand && (await isBlockedPair(tx, actor.userId, errand.customerId))) return fail(MESSAGES_CLOSED);
    const moved = await tx.errand.updateMany({
      where: { id: errandId, kind: "PHARMACY", payeeUserId: actor.userId, status: "REQUESTED", callRequiredAt: null },
      data: { callRequiredAt: new Date() },
    });
    if (moved.count !== 1) return fail("A call can be asked for once, before approval");
    await recordAuditStrict(tx, { actorUserId: actor.userId, actorRole: actor.role, action: "errand.pharmacy.call_required", entityType: "Errand", entityId: errandId });
    return { ok: true, value: null };
  });
}

/**
 * The customer's number, for the call the pharmacist asked for and only while it is waiting.
 * Given when they press Call, never printed on the page (R11's rule), and each time audited.
 */
export async function customerNumberForCall(db: Db, actor: Actor, errandId: string): Promise<StepResult<{ phone: string }>> {
  return db.$transaction(async (tx) => {
    const errand = await tx.errand.findFirst({
      where: { id: errandId, kind: "PHARMACY", payeeUserId: actor.userId, status: "REQUESTED", callRequiredAt: { not: null }, callDoneAt: null },
      select: { customerId: true, customer: { select: { phone: true } } },
    });
    if (!errand) return fail("No call is waiting on this order");
    if (await isBlockedPair(tx, actor.userId, errand.customerId)) return fail(MESSAGES_CLOSED);
    await recordAuditStrict(tx, { actorUserId: actor.userId, actorRole: actor.role, action: "errand.pharmacy.call_dial", entityType: "Errand", entityId: errandId });
    return { ok: true, value: { phone: errand.customer.phone } };
  });
}

/** The pharmacist records that the call took place. What was said is not stored. */
export async function recordCall(db: Db, actor: Actor, errandId: string): Promise<StepResult> {
  return db.$transaction(async (tx) => {
    const moved = await tx.errand.updateMany({
      where: { id: errandId, kind: "PHARMACY", payeeUserId: actor.userId, status: "REQUESTED", callRequiredAt: { not: null }, callDoneAt: null },
      data: { callDoneAt: new Date() },
    });
    if (moved.count !== 1) return fail("No call is waiting on this order");
    await recordAuditStrict(tx, { actorUserId: actor.userId, actorRole: actor.role, action: "errand.pharmacy.call_done", entityType: "Errand", entityId: errandId });
    return { ok: true, value: null };
  });
}

export async function checkScript(db: Db, actor: Actor, errandId: string): Promise<StepResult> {
  return db.$transaction(async (tx) => {
    const moved = await tx.errand.updateMany({
      where: { id: errandId, kind: "PHARMACY", payeeUserId: actor.userId, status: "REQUESTED", scriptKey: { not: null }, scriptCheckedAt: null },
      data: { scriptCheckedAt: new Date(), scriptCheckedById: actor.userId },
    });
    if (moved.count !== 1) return fail("There is no unchecked prescription on this order");
    await recordAuditStrict(tx, { actorUserId: actor.userId, actorRole: actor.role, action: "errand.pharmacy.script_checked", entityType: "Errand", entityId: errandId });
    return { ok: true, value: null };
  });
}

/** The pharmacy refuses an order: a cold-chain item, no stock, a script it cannot accept. */
export async function declinePharmacyErrand(db: Db, actor: Actor, errandId: string, reason: string): Promise<StepResult> {
  if (!(reason in PHARMACY_DECLINE_REASONS)) return fail("Choose a reason");
  return db.$transaction(async (tx) => {
    const moved = await tx.errand.updateMany({
      // Before the deposit only: once money has moved, a refund is between the pharmacy and the customer.
      where: { id: errandId, kind: "PHARMACY", payeeUserId: actor.userId, status: { in: ["REQUESTED", "ACCEPTED"] } },
      data: { status: "DECLINED", declineReason: reason as PharmacyDeclineReason, cancelledAt: new Date(), requestEnc: null },
    });
    if (moved.count !== 1) return fail("This order can no longer be declined here");
    await recordAuditStrict(tx, { actorUserId: actor.userId, actorRole: actor.role, action: "errand.pharmacy.decline", entityType: "Errand", entityId: errandId, detail: { reason } });
    return { ok: true, value: null };
  });
}

/** Sealed, slip inside: the order goes to the riders through the ordinary delivery flow. */
export async function sealPharmacyErrand(db: Db, actor: Actor, errandId: string): Promise<StepResult<{ orderId: string }>> {
  return db.$transaction(async (tx) => {
    const moved = await tx.errand.updateMany({
      where: { id: errandId, kind: "PHARMACY", payeeUserId: actor.userId, status: "DEPOSIT_CONFIRMED" },
      // Once sealed, delivery and fees need nothing of what was ordered: the pharmacy's own
      // system keeps the record (question 25), so the order's text is not kept here.
      data: { status: "PACKED", packedAt: new Date(), requestEnc: null },
    });
    if (moved.count !== 1) return fail("Seal an order only after confirming its deposit");
    const { orderId } = await dispatchErrand(tx, errandId, newErrandHandoverCode());
    await recordAuditStrict(tx, { actorUserId: actor.userId, actorRole: actor.role, action: "errand.pharmacy.seal", entityType: "Errand", entityId: errandId, detail: { orderId } });
    return { ok: true, value: { orderId } };
  });
}

/** The pharmacist answers in the order's conversation. Encrypted; never a model (ER-6). */
export async function pharmacistReply(db: Db, actor: Actor, errandId: string, message: string): Promise<StepResult> {
  const text = message.trim();
  if (text.length < 1 || text.length > 1000) return fail("Write a reply of up to 1000 characters");
  return db.$transaction(async (tx) => {
    const errand = await tx.errand.findFirst({
      where: { id: errandId, kind: "PHARMACY", payeeUserId: actor.userId },
      select: { status: true, customerId: true },
    });
    if (!errand) return fail("No such order");
    if (!(await hasAcceptedTerms(tx, actor.userId))) return fail("Accept the terms of use first: they are at the top of this page");
    if (await isBlockedPair(tx, actor.userId, errand.customerId)) return fail(MESSAGES_CLOSED);
    // The customer cannot write on a finished order either: a reply there would go nowhere.
    if (["DELIVERED", "CANCELLED", "DECLINED"].includes(errand.status)) return fail("This order is finished, so its conversation is closed");
    await tx.errandMessage.create({ data: { errandId, author: "PHARMACY", authorUserId: actor.userId, bodyEnc: encryptField(text) } });
    await recordAuditStrict(tx, { actorUserId: actor.userId, actorRole: actor.role, action: "errand.message.pharmacy", entityType: "Errand", entityId: errandId });
    return { ok: true, value: null };
  });
}

/** Saves the payee's own bank account, encrypted, keeping only the last four in the clear. */
export async function savePayeeAccount(db: Db, actor: Actor, details: PayeeDetails): Promise<StepResult> {
  const refusal = payeeDetailsRefusal(details);
  if (refusal) return fail(refusal);
  const detailsEnc = encryptField(JSON.stringify(details));
  const last4 = details.accountNumber.slice(-4);
  return db.$transaction(async (tx) => {
    await tx.payeeAccount.upsert({
      where: { userId: actor.userId },
      create: { userId: actor.userId, detailsEnc, last4 },
      update: { detailsEnc, last4 },
    });
    await recordAuditStrict(tx, { actorUserId: actor.userId, actorRole: actor.role, action: "payee.account.save", entityType: "PayeeAccount", entityId: actor.userId, detail: { last4 } });
    return { ok: true, value: null };
  });
}

/** Decrypts a stored message or request; an unreadable one reads as a notice, never throws. */
export function readSealed(enc: string): string {
  try {
    return decryptField(enc);
  } catch {
    return "(this text can no longer be read)";
  }
}
