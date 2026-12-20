import { randomInt } from "node:crypto";
import { recordAuditStrict } from "./audit";
import { decryptField, encryptField } from "./crypto";
import {
  PHARMACY_DECLINE_REASONS,
  depositCents,
  dispatchErrand,
  limitRefusal,
  payeeDetailsRefusal,
  rands,
  toCents,
  type PayeeDetails,
  type PharmacyDeclineReason,
} from "./errands";
import type { PrismaClient } from "./generated/prisma/index";

/**
 * The errand steps the API and the portal share (ADR 0017). Each is one transaction with a
 * conditional write on the state it expects, and an audit row; none moves money. The portal
 * runs them as `ride_portal`, the API as `ride_api`: the grants in migration 9k_errands are
 * what each needs, and no more.
 */

type Db = Pick<PrismaClient, "$transaction">;
export type StepResult<T = null> = { ok: true; value: T } | { ok: false; error: string };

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
      where: { id: errandId, payeeUserId: actor.userId, status: "ACCEPTED" },
      data: { status: "DEPOSIT_CONFIRMED", depositConfirmedAt: new Date() },
    });
    if (moved.count !== 1) return fail("Only the payee can confirm a deposit, once, on an accepted errand");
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

// ─── The pharmacy's steps (portal) ────────────────────────────

/**
 * The pharmacist prices an order. A prescription order needs the script checked first
 * (ER-7); the price must be within the limit; the deposit is 50% rounded up to R10.
 */
export async function quotePharmacyErrand(db: Db, actor: Actor, errandId: string, goodsRands: number): Promise<StepResult> {
  if (!Number.isFinite(goodsRands) || goodsRands <= 0) return fail("Enter the medicine's price");
  return db.$transaction(async (tx) => {
    const errand = await tx.errand.findFirst({
      where: { id: errandId, kind: "PHARMACY", payeeUserId: actor.userId },
      select: { status: true, needsPrescription: true, scriptCheckedAt: true, orderLimit: true, depositPercent: true },
    });
    if (!errand) return fail("No such order");
    if (errand.needsPrescription && !errand.scriptCheckedAt) return fail("Check the prescription before pricing");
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
    await recordAuditStrict(tx, { actorUserId: actor.userId, actorRole: actor.role, action: "errand.pharmacy.quote", entityType: "Errand", entityId: errandId, detail: { goods: rands(goods) } });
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
      data: { status: "DECLINED", declineReason: reason as PharmacyDeclineReason, cancelledAt: new Date() },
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
      data: { status: "PACKED", packedAt: new Date() },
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
    const errand = await tx.errand.findFirst({ where: { id: errandId, kind: "PHARMACY", payeeUserId: actor.userId }, select: { id: true } });
    if (!errand) return fail("No such order");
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
