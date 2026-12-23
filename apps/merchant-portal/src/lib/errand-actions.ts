"use server";

import { revalidatePath } from "next/cache";
import { recordAuditStrict } from "@ride/db";
import {
  checkScript,
  closeErrand,
  confirmBalance,
  confirmDeposit,
  customerNumberForCall,
  declinePharmacyErrand,
  pharmacistReply,
  quotePharmacyErrand,
  recordCall,
  requireCall,
  savePayeeAccount,
  sealPharmacyErrand,
  type StepResult,
} from "@ride/db/errand-ops";
import { errandAlert, type ErrandEvent } from "@ride/db/errand-alerts";
import { reportPharmacyCustomer } from "@ride/db/report-ops";
import { TERMS_VERSION, acceptTerms } from "@ride/db/terms";
import { sendPushToMany, sendPushToUser } from "./notifications";
import { prisma } from "./prisma";
import { photoStore } from "./photo-store";
import { requestIp } from "./audit";
import { sessionFor, sessionWith } from "./session";
import type { FormState } from "./event-actions";

/**
 * The portal's errand actions (backlog R9 and R10, ADR 0017). Every export is a public POST
 * endpoint: each checks the session from the database first. The pharmacy's steps live in
 * `@ride/db/errand-ops`, which the integration suite runs as `ride_portal`, and each is
 * scoped there to errands whose payee is the signed-in pharmacy (no errand id alone opens
 * another's order).
 */

const NOT_ALLOWED: FormState = { error: "Not authenticated" };
const field = (form: FormData, name: string) => String(form.get(name) ?? "").trim();

/** The signed-in merchant, only if their store is the partner pharmacy. */
async function pharmacySession() {
  const session = await sessionFor("merchant");
  if (!session || !session.merchantId) return null;
  const pharmacy = await prisma.store.findFirst({ where: { merchantId: session.merchantId, isPharmacy: true }, select: { id: true } });
  return pharmacy ? { userId: session.userId, role: session.role } : null;
}

/**
 * The pharmacy, not Kasi Move, keeps prescription records (the owner's cautious default,
 * question 25): once an order is sealed or declined, the script photo leaves our store. The
 * check itself stays recorded (`scriptCheckedAt`, the audit row).
 */
async function forgetScript(errandId: string): Promise<void> {
  const errand = await prisma.errand.findUnique({ where: { id: errandId }, select: { scriptKey: true } });
  if (!errand?.scriptKey) return;
  await photoStore()?.remove(errand.scriptKey);
  await prisma.errand.updateMany({ where: { id: errandId, scriptKey: errand.scriptKey }, data: { scriptKey: null } });
}

function answer(result: StepResult<unknown>): FormState {
  if (!result.ok) return { error: result.error };
  revalidatePath("/dashboard/pharmacy");
  return { ok: true };
}

/** Tells whoever the next step waits on, after the step has committed; it never fails the step (ER-14). */
function alertErrand(errandId: string, event: ErrandEvent): Promise<void> {
  return errandAlert(prisma, { toUser: sendPushToUser, toMany: sendPushToMany }, errandId, event, (error) =>
    console.warn("[portal] errand alert failed", { errandId, event, error })
  );
}

type Step = (actor: { userId: string; role: string }, errandId: string, form: FormData) => Promise<StepResult<unknown>>;

function pharmacyStep(step: Step, event?: ErrandEvent) {
  return async (_prev: FormState, form: FormData): Promise<FormState> => {
    const actor = await pharmacySession();
    if (!actor) return NOT_ALLOWED;
    const errandId = field(form, "errandId");
    if (!errandId) return { error: "No order chosen" };
    const result = await step(actor, errandId, form);
    if (result.ok && event) await alertErrand(errandId, event);
    return answer(result);
  };
}

const quoteActionStep = pharmacyStep((a, id, f) =>
  quotePharmacyErrand(prisma, a, id, Number(field(f, "goods")), { exclusionsApplied: f.get("exclusionsApplied") === "on" }),
  "APPROVED"
);
export async function quoteAction(prev: FormState, form: FormData): Promise<FormState> {
  return quoteActionStep(prev, form);
}
const checkScriptActionStep = pharmacyStep((a, id) => checkScript(prisma, a, id));
export async function checkScriptAction(prev: FormState, form: FormData): Promise<FormState> {
  return checkScriptActionStep(prev, form);
}
const declineActionStep = pharmacyStep(async (a, id, f) => {
  const result = await declinePharmacyErrand(prisma, a, id, field(f, "reason"));
  if (result.ok) await forgetScript(id);
  return result;
}, "DECLINED");
export async function declineAction(prev: FormState, form: FormData): Promise<FormState> {
  return declineActionStep(prev, form);
}
const requireCallActionStep = pharmacyStep((a, id) => requireCall(prisma, a, id), "CALL_REQUIRED");
export async function requireCallAction(prev: FormState, form: FormData): Promise<FormState> {
  return requireCallActionStep(prev, form);
}
const recordCallActionStep = pharmacyStep((a, id) => recordCall(prisma, a, id));
export async function recordCallAction(prev: FormState, form: FormData): Promise<FormState> {
  return recordCallActionStep(prev, form);
}
const confirmDepositActionStep = pharmacyStep((a, id) => confirmDeposit(prisma, a, id), "DEPOSIT_CONFIRMED");
export async function confirmDepositAction(prev: FormState, form: FormData): Promise<FormState> {
  return confirmDepositActionStep(prev, form);
}
const sealActionStep = pharmacyStep(async (a, id) => {
  const result = await sealPharmacyErrand(prisma, a, id);
  if (result.ok) await forgetScript(id);
  return result;
}, "PACKED");
export async function sealAction(prev: FormState, form: FormData): Promise<FormState> {
  return sealActionStep(prev, form);
}
const confirmBalanceActionStep = pharmacyStep((a, id) => confirmBalance(prisma, a, id));
export async function confirmBalanceAction(prev: FormState, form: FormData): Promise<FormState> {
  return confirmBalanceActionStep(prev, form);
}
const replyActionStep = pharmacyStep((a, id, f) => pharmacistReply(prisma, a, id, field(f, "message")), "REPLY");
export async function replyAction(prev: FormState, form: FormData): Promise<FormState> {
  return replyActionStep(prev, form);
}

/** The pharmacist reports this order's customer to our team. It blocks nobody and changes nothing (ADR 0021). */
export async function reportCustomerAction(_prev: FormState, form: FormData): Promise<FormState> {
  const actor = await pharmacySession();
  if (!actor) return NOT_ALLOWED;
  const result = await reportPharmacyCustomer(
    prisma,
    actor,
    field(form, "errandId"),
    { category: field(form, "category"), note: field(form, "note") },
    { ip: await requestIp() }
  );
  return result.ok ? { ok: true } : { error: result.error };
}

/** Records that the pharmacist accepted the terms the page showed, before a first reply (MS-8). */
export async function acceptTermsAction(_prev: FormState, form: FormData): Promise<FormState> {
  const actor = await pharmacySession();
  if (!actor) return NOT_ALLOWED;
  if (form.get("agree") !== "on") return { errors: { agree: "Tick this first" } };
  const result = await acceptTerms(prisma, actor, field(form, "version") || TERMS_VERSION, "portal");
  if (!result.ok) return { error: result.error };
  revalidatePath("/dashboard/pharmacy");
  return { ok: true };
}

export async function savePharmacyAccountAction(_prev: FormState, form: FormData): Promise<FormState> {
  const actor = await pharmacySession();
  if (!actor) return NOT_ALLOWED;
  return answer(
    await savePayeeAccount(prisma, actor, {
      bank: field(form, "bank"),
      accountHolder: field(form, "accountHolder"),
      accountNumber: field(form, "accountNumber"),
      branchCode: field(form, "branchCode"),
    })
  );
}

/** The dialler link for the call the pharmacist asked for: only while it is waiting, and audited. */
export async function callCustomerAction(errandId: unknown): Promise<{ dial?: string; error?: string }> {
  const actor = await pharmacySession();
  if (!actor) return { error: "Not authenticated" };
  if (typeof errandId !== "string" || !errandId) return { error: "No order chosen" };
  const result = await customerNumberForCall(prisma, actor, errandId);
  return result.ok ? { dial: `tel:${result.value.phone}` } : { error: result.error };
}

// ─── The admin's side ─────────────────────────────────────────

/** Closes an errand that cannot finish (Proposed, ADR 0017). It moves and refunds no money. */
export async function closeErrandAction(_prev: FormState, form: FormData): Promise<FormState> {
  const session = await sessionWith("errands.close");
  if (!session) return NOT_ALLOWED;
  const errandId = field(form, "errandId");
  if (!errandId) return { error: "No errand chosen" };
  const result = await closeErrand(prisma, { userId: session.userId, role: session.role }, errandId, field(form, "reason"));
  if (!result.ok) return { error: result.error };
  await forgetScript(errandId);
  await alertErrand(errandId, "CLOSED");
  revalidatePath("/dashboard/errands");
  return { ok: true };
}

function money(form: FormData, name: string): number | null {
  const value = Number(field(form, name));
  return Number.isFinite(value) && value >= 0 && value <= 100_000 ? Math.round(value * 100) / 100 : null;
}

/**
 * Saves the errand settings. The fee amounts stay marked PLACEHOLDER until the admin ticks
 * that they are the owner's decision; the old and new values go in the audit row.
 */
export async function saveErrandSettingsAction(_prev: FormState, form: FormData): Promise<FormState> {
  const session = await sessionWith("errands.configure");
  if (!session) return NOT_ALLOWED;
  const values = {
    shopperFeeBase: money(form, "shopperFeeBase"),
    pharmacyServiceFee: money(form, "pharmacyServiceFee"),
    orderLimit: money(form, "orderLimit"),
  };
  const depositPercent = Number(field(form, "depositPercent"));
  const bigListStores = Number(field(form, "bigListStores"));
  const bigListPercent = Number(field(form, "bigListPercent"));
  const minCompletedJobs = Number(field(form, "minCompletedJobs"));
  const errors: Record<string, string> = {};
  for (const [k, v] of Object.entries(values)) if (v === null) errors[k] = "Enter an amount in rands";
  if (!(values.orderLimit && values.orderLimit > 0)) errors.orderLimit = "The limit must be more than R0";
  if (!Number.isInteger(depositPercent) || depositPercent < 1 || depositPercent > 100) errors.depositPercent = "A whole percentage, 1 to 100: a deposit is never R0";
  if (!Number.isInteger(bigListStores) || bigListStores < 1 || bigListStores > 20) errors.bigListStores = "A whole number of stores, 1 to 20";
  if (!Number.isInteger(bigListPercent) || bigListPercent < 0 || bigListPercent > 500) errors.bigListPercent = "A whole percentage, 0 to 500";
  if (!Number.isInteger(minCompletedJobs) || minCompletedJobs < 0 || minCompletedJobs > 50) errors.minCompletedJobs = "A whole number, 0 to 50";
  if (Object.keys(errors).length > 0) return { errors };
  const ownerDecided = form.get("ownerDecided") === "on";

  await prisma.$transaction(async (tx) => {
    const before = await tx.errandConfig.findUniqueOrThrow({ where: { id: "default" } });
    await tx.errandConfig.update({
      where: { id: "default" },
      data: {
        shopperFeeBase: values.shopperFeeBase as number,
        shopperFeeBigListStores: bigListStores,
        shopperFeeBigListPercent: bigListPercent,
        pharmacyServiceFee: values.pharmacyServiceFee as number,
        orderLimit: values.orderLimit as number,
        depositPercent,
        minCompletedJobs,
        feesSetAt: ownerDecided ? (before.feesSetAt ?? new Date()) : null,
        updatedById: session.userId,
      },
    });
    await recordAuditStrict(tx, {
      actorUserId: session.userId,
      actorRole: session.role,
      action: "errands.settings.update",
      entityType: "ErrandConfig",
      entityId: "default",
      detail: {
        before: {
          shopperFeeBase: before.shopperFeeBase.toFixed(2),
          bigListStores: before.shopperFeeBigListStores,
          bigListPercent: before.shopperFeeBigListPercent,
          pharmacyServiceFee: before.pharmacyServiceFee.toFixed(2),
          orderLimit: before.orderLimit.toFixed(2),
          depositPercent: before.depositPercent,
          minCompletedJobs: before.minCompletedJobs,
          ownerDecided: before.feesSetAt !== null,
        },
        after: { ...values, bigListStores, bigListPercent, depositPercent, minCompletedJobs, ownerDecided },
      },
    });
  });
  revalidatePath("/dashboard/errands");
  return { ok: true };
}
