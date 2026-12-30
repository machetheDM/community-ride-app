"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { recordAuditStrict } from "@ride/db";
import { checkSecondStep, setUpAuthenticator } from "@ride/db/admin-authenticator";
import { canTransitionOrder, type OrderStatus } from "@ride/db/lifecycle";
import { alertOrderStep, cancelOrder } from "@ride/db/order-moves";
import { issueOtp, maskPhone, normaliseSaMobile, portalOtpStore, smsTransportFromEnv, SmsSendError, verifyOtp } from "@ride/db/otp";
import { signOutEverywhere as signOutEverywhereInDb } from "@ride/db/refresh";
import { prisma } from "./prisma";
import { endSession, sessionFor, startSession } from "./session";
import {
  CODE_REFUSED,
  drawSetUp,
  dropTicket,
  giveTicket,
  readTicket,
  SET_UP_REFUSED,
  startSecondStep,
  STEP_EXPIRED,
  ticketAdmin,
  ticketSecret,
  TOO_MANY_CODES,
  type AppSetUp,
} from "./second-step";
import { auditPortal, requestIp } from "./audit";
import { isMerchantSettableOrderStatus } from "./access";
import { parseComplexForm } from "./complex-form";
import { ownOrders } from "./store-orders";
import { sendPushToMany, sendPushToUser } from "./notifications";

/**
 * Every export here is a public HTTP endpoint: Next.js turns each into a POST
 * handler anyone can call with any arguments, whatever the UI shows. So each one
 * re-checks the session, the role and ownership itself, and treats its arguments
 * as untrusted input.
 */

// ── Sign-in ─────────────────────────────────────────────────────────────────

export interface SignInState {
  /** An admin has three more: their app's code, or setting the app up and then the recovery codes (ADR 0023). */
  step: "phone" | "code" | "second-step" | "set-up" | "recovery-codes";
  /** Normalised, echoed into the second step's hidden field. */
  phone?: string;
  error?: string;
  notice?: string;
  setUp?: AppSetUp;
  /** Shown once, straight after the set-up; only their hashes are kept. */
  recoveryCodes?: string[];
}

const INVALID_PHONE = "Enter a South African mobile number, such as 082 123 4567.";
const SMS_UNAVAILABLE = "SMS is not configured, so sign-in codes cannot be sent. Contact the platform administrator.";
/**
 * Said whether or not the number has portal access, and whether or not a code was
 * actually sent. The old message ("No merchant account is registered for this
 * number") confirmed which numbers were merchants (threat model PA-1).
 */
const CODE_NOTICE =
  "If this number can sign in to the portal, a 6-digit code is on its way. It lasts 10 minutes, and at most 3 codes can be sent every 15 minutes.";
/** One message for a wrong, expired or burned code, a locked phone, and an account that may not sign in. */
const SIGN_IN_FAILED = "That code is not valid. Check it, or request a new one.";

/** Who may sign in to the portal at all. A MERCHANT needs a merchant profile to have anything to see. */
async function findPortalUser(phone: string) {
  const user = await prisma.user.findUnique({
    where: { phone },
    select: { id: true, role: true, isActive: true, tokenVersion: true, merchantProfile: { select: { id: true } } },
  });
  if (!user) return { user: null, eligible: false } as const;
  const eligible = user.isActive && (user.role === "ADMIN" || (user.role === "MERCHANT" && user.merchantProfile !== null));
  return { user, eligible } as const;
}

async function sendCode(phone: string): Promise<SignInState> {
  const sms = smsTransportFromEnv();
  if (!sms) return { step: "phone", error: SMS_UNAVAILABLE };

  // A code is only issued, and an SMS only paid for, when the number has portal
  // access. Everyone else sees the same notice and the same next step.
  const { eligible } = await findPortalUser(phone);
  if (eligible) {
    // Exempt from the platform's daily ceiling (AU-9), though counted: only numbers
    // with portal access get a code, so the portal cannot pump messages, and an
    // admin must still be able to sign in while the API's sign-in is paused.
    try {
      const result = await issueOtp(portalOtpStore(prisma), phone, { sms, exemptFromCeiling: true });
      if (!result.ok) {
        // Not surfaced as its own message: it would differ between numbers with
        // access and numbers without (which are never capped), and so reveal them.
        console.warn(`[portal] OTP send cap reached for ${maskPhone(phone)}`);
      }
    } catch (error) {
      // The same reason: a send failure shown here would mark the number as one
      // with access. The code was burned; the person asks again.
      if (!(error instanceof SmsSendError)) throw error;
      console.error(`[portal] OTP not sent to ${maskPhone(phone)}: ${error.message}`);
    }
  }
  return { step: "code", phone, notice: CODE_NOTICE };
}

async function checkCode(phone: string, code: string): Promise<SignInState> {
  const result = await verifyOtp(portalOtpStore(prisma), phone, code);
  const { user, eligible } = await findPortalUser(phone);

  if (!result.ok || !user || !eligible || (user.role !== "MERCHANT" && user.role !== "ADMIN")) {
    const reason = !result.ok ? result.reason : !user ? "no_account" : !user.isActive ? "inactive" : "not_eligible";
    // Never the code itself.
    await auditPortal({
      actorUserId: user?.id ?? null,
      actorRole: user?.role ?? null,
      action: "portal.signin.fail",
      entityType: "User",
      entityId: user?.id ?? null,
      detail: { reason, phone: maskPhone(phone) },
    });
    return { step: "code", phone, error: SIGN_IN_FAILED };
  }

  // An admin is not in yet: a text message can be read by others (threat model OC-9).
  if (user.role === "ADMIN") {
    const setUp = await startSecondStep({ id: user.id, phone, tokenVersion: user.tokenVersion });
    return setUp ? { step: "set-up", setUp } : { step: "second-step" };
  }

  await startSession({ id: user.id, role: user.role, tokenVersion: user.tokenVersion });
  await auditPortal({
    actorUserId: user.id,
    actorRole: user.role,
    action: "portal.signin.ok",
    entityType: "User",
    entityId: user.id,
  });
  redirect("/dashboard");
}

/** The end of an admin's sign-in, whichever way the second step was passed. */
async function letAdminIn(admin: { id: string; tokenVersion: number }, secondStep: string, to = "/dashboard"): Promise<never> {
  await startSession({ id: admin.id, role: "ADMIN", tokenVersion: admin.tokenVersion, secondStep: true });
  await dropTicket();
  await auditPortal({
    actorUserId: admin.id,
    actorRole: "ADMIN",
    action: "portal.signin.ok",
    entityType: "User",
    entityId: admin.id,
    detail: { secondStep },
  });
  redirect(to);
}

/** Who is half-way through signing in, from their ticket. Never from the form. */
async function halfWay(purpose: "second-step" | "set-up" | "passed") {
  const ticket = await readTicket(purpose);
  const admin = ticket && (await ticketAdmin(ticket));
  return ticket && admin ? { ticket, admin } : null;
}

async function checkAppCode(code: string): Promise<SignInState> {
  const at = await halfWay("second-step");
  if (!at) return { step: "phone", error: STEP_EXPIRED };
  const result = await checkSecondStep(prisma, { userId: at.admin.id, code });
  if (!result.ok) {
    await auditPortal({
      actorUserId: at.admin.id,
      actorRole: "ADMIN",
      action: "portal.signin.fail",
      entityType: "User",
      entityId: at.admin.id,
      detail: { reason: `second_step_${result.reason}` },
    });
    return { step: "second-step", error: result.reason === "locked" ? TOO_MANY_CODES : CODE_REFUSED };
  }
  // A recovery code usually means a lost phone: straight to where a new one is set up.
  return letAdminIn(at.admin, result.used, result.used === "recovery_code" ? "/dashboard/security" : "/dashboard");
}

async function confirmSetUp(code: string): Promise<SignInState> {
  const at = await halfWay("set-up");
  if (!at) return { step: "phone", error: STEP_EXPIRED };
  const secret = ticketSecret(at.ticket);
  const result = await setUpAuthenticator(prisma, { userId: at.admin.id, secret, code });
  if (!result.ok) {
    // Set up in another tab meanwhile: this one's app was never the admin's.
    if (result.reason === "already_set_up") return { step: "phone", error: STEP_EXPIRED };
    return { step: "set-up", setUp: drawSetUp(secret, at.admin.phone), error: SET_UP_REFUSED };
  }
  await auditPortal({
    actorUserId: at.admin.id,
    actorRole: "ADMIN",
    action: "admin.authenticator.set_up",
    entityType: "User",
    entityId: at.admin.id,
  });
  // The session waits for "I have saved them": with one, the sign-in page would leave for the
  // dashboard at once and take the only sight of the recovery codes with it.
  await giveTicket({ purpose: "passed", userId: at.admin.id, tokenVersion: at.admin.tokenVersion });
  return { step: "recovery-codes", recoveryCodes: result.recoveryCodes };
}

/**
 * The sign-in form's single action: `intent` is `send` (phone, or resend), `verify` (phone
 * and code) or `restart` (use a different number). An admin goes on with `app-code`, or with
 * `set-up` and `finish` the first time.
 */
export async function signIn(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const intent = String(formData.get("intent") ?? "");
  if (intent === "restart") {
    await dropTicket();
    return { step: "phone" };
  }
  // These three read the person from the signed ticket, so they come before any phone number.
  const typed = String(formData.get("code") ?? "").slice(0, 40).replace(/\s+/g, "");
  if (intent === "app-code") return checkAppCode(typed);
  if (intent === "set-up") return confirmSetUp(typed);
  if (intent === "finish") {
    const at = await halfWay("passed");
    return at ? letAdminIn(at.admin, "set_up") : { step: "phone", error: STEP_EXPIRED };
  }

  const phone = normaliseSaMobile(String(formData.get("phone") ?? "").slice(0, 32));
  if (!phone) return { step: "phone", error: INVALID_PHONE };

  if (intent === "send") return sendCode(phone);
  if (intent === "verify") {
    if (!/^\d{6}$/.test(typed)) return { step: "code", phone, error: "Enter the 6-digit code from the SMS." };
    return checkCode(phone, typed);
  }
  return { step: "phone" };
}

export async function signOut() {
  await endSession();
  redirect("/login");
}

/**
 * Ends every session this user has: the portal's on every browser, the mobile
 * apps' access tokens (which carry the same `tokenVersion`), and every mobile
 * refresh-token family, so no phone can mint a new token afterwards (ADR 0010).
 */
export async function signOutEverywhere() {
  const session = await sessionFor("any");
  if (session) {
    await signOutEverywhereInDb(prisma, session.userId);
    await auditPortal({
      actorUserId: session.userId,
      actorRole: session.role,
      action: "auth.logout_all",
      entityType: "User",
      entityId: session.userId,
    });
  }
  await endSession();
  redirect("/login");
}

// ── Orders and stores ───────────────────────────────────────────────────────

export type ActionResult = { ok: true } | { error: string };

function isId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 64;
}

export async function updateOrderStatus(orderId: unknown, status: unknown): Promise<ActionResult> {
  const session = await sessionFor("merchant");
  if (!session || session.merchantId === null) return { error: "Not authenticated" };
  if (!isId(orderId)) return { error: "Order not found" };
  // DELIVERED and OUT_FOR_DELIVERY are not a store's to set; the rider and the
  // customer's handover are.
  if (!isMerchantSettableOrderStatus(status)) return { error: "A store cannot set that status" };

  // Ownership: the order must belong to one of this merchant's stores, with the
  // merchant id taken from the database, never from the request. `ownOrders` leaves out an
  // errand's delivery order, which moves only with its rider (ADR 0017).
  const order = await prisma.order.findFirst({
    where: { ...ownOrders(session.merchantId), id: orderId },
    select: { id: true, status: true },
  });
  if (!order) return { error: "Order not found" };

  // The step must exist in the order lifecycle from the status just read: a store
  // cannot skip PREPARING, go backwards, or reopen a cancelled order. The same
  // table the API enforces (packages/db/src/lifecycle.ts), so the two apps cannot
  // disagree about what a store may do.
  if (!canTransitionOrder(order.status as OrderStatus, status, "MERCHANT")) {
    return { error: `An order that is ${order.status.replace(/_/g, " ").toLowerCase()} cannot move to that status` };
  }

  const now = new Date();
  const ip = await requestIp();
  const changed = await prisma.$transaction(async (tx) => {
    // Conditional on the status just read (AGENTS.md rule 7): if a rider or a
    // second tab moved the order in between, this changes nothing rather than
    // overwriting their change with a decision made on stale data.
    // A cancel also returns the stock and frees a rider who had taken the job.
    const moved =
      status === "CANCELLED"
        ? await cancelOrder(tx, { id: order.id, from: order.status as OrderStatus, by: "MERCHANT" })
        : (
            await tx.order.updateMany({
              where: { id: order.id, status: order.status },
              data: {
                status,
                ...(status === "CONFIRMED" ? { confirmedAt: now } : {}),
                ...(status === "PREPARING" ? { preparedAt: now } : {}),
                ...(status === "READY_FOR_PICKUP" ? { readyAt: now } : {}),
              },
            })
          ).count === 1;
    if (!moved) return false;
    // In the same transaction: a status change with no record of who made it
    // does not commit.
    await recordAuditStrict(tx, {
      actorUserId: session.userId,
      actorRole: session.role,
      action: "order.status",
      entityType: "Order",
      entityId: order.id,
      ip,
      detail: { channel: "portal", from: order.status, to: status },
    });
    return true;
  });
  if (!changed) return { error: "This order changed while you were looking at it. Refresh and try again." };

  // The customer, nearby riders for a new job, and the rider who holds it: the API's own rules.
  await alertOrderStep(prisma, { toUser: sendPushToUser, toMany: sendPushToMany }, order.id, status, "MERCHANT", (error) =>
    // The order has moved; a failed push must not tell the merchant otherwise.
    console.warn("[portal] order alert failed", { orderId: order.id, error })
  );

  revalidatePath("/dashboard/orders");
  revalidatePath("/dashboard");
  return { ok: true };
}

export async function toggleStoreOpen(storeId: unknown, isOpen: unknown): Promise<ActionResult> {
  const session = await sessionFor("merchant");
  if (!session || session.merchantId === null) return { error: "Not authenticated" };
  if (!isId(storeId) || typeof isOpen !== "boolean") return { error: "Store not found" };
  const merchantId = session.merchantId;

  const ip = await requestIp();
  const changed = await prisma.$transaction(async (tx) => {
    // Scoped by merchant in the write itself, so another merchant's store id
    // changes nothing.
    const { count } = await tx.store.updateMany({ where: { id: storeId, merchantId }, data: { isOpen } });
    if (count === 0) return false;
    await recordAuditStrict(tx, {
      actorUserId: session.userId,
      actorRole: session.role,
      action: isOpen ? "store.open" : "store.close",
      entityType: "Store",
      entityId: storeId,
      ip,
      detail: { channel: "portal" },
    });
    return true;
  });
  if (!changed) return { error: "Store not found" };

  revalidatePath("/dashboard/store");
  revalidatePath("/dashboard");
  return { ok: true };
}

// ── Shopping complexes (admin) ──────────────────────────────────────────────

export interface ComplexFormState {
  ok?: boolean;
  errors?: Record<string, string>;
  error?: string;
}

/**
 * Creates a shopping complex (docs/PLAN.md Phase 2.2). ADMIN only: a complex sets
 * the delivery fee and the delivery zone for every store in it, so it is platform
 * configuration, not a merchant's choice. Every field is parsed by
 * parseComplexForm, because this is a public endpoint whatever the page shows.
 */
export async function createComplex(_prev: ComplexFormState, formData: FormData): Promise<ComplexFormState> {
  const session = await sessionFor("admin");
  if (!session) return { error: "Not authenticated" };

  const parsed = parseComplexForm(Object.fromEntries(formData));
  if (!parsed.ok) return { errors: parsed.errors };
  const input = parsed.value;

  const ip = await requestIp();
  try {
    await prisma.$transaction(async (tx) => {
      const complex = await tx.complex.create({ data: input });
      await recordAuditStrict(tx, {
        actorUserId: session.userId,
        actorRole: session.role,
        action: "complex.create",
        entityType: "Complex",
        entityId: complex.id,
        ip,
        detail: {
          channel: "portal",
          slug: input.slug,
          deliveryRadiusKm: input.deliveryRadiusKm,
          deliveryFee: input.deliveryFee,
        },
      });
    });
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") {
      return { errors: { name: "A complex with this name already exists" } };
    }
    throw error;
  }

  revalidatePath("/dashboard/complexes");
  return { ok: true };
}

/**
 * Puts a store in a complex, or takes it out (complexId null). ADMIN only, for the
 * same reason: it changes what the store's customers pay for delivery and where
 * it delivers. The before and after are audited.
 */
export async function setStoreComplex(storeId: unknown, complexId: unknown): Promise<ActionResult> {
  const session = await sessionFor("admin");
  if (!session) return { error: "Not authenticated" };
  if (!isId(storeId)) return { error: "Store not found" };
  if (complexId !== null && !isId(complexId)) return { error: "Complex not found" };

  const ip = await requestIp();
  const result = await prisma.$transaction(async (tx) => {
    const store = await tx.store.findUnique({ where: { id: storeId }, select: { complexId: true } });
    if (!store) return "Store not found";
    if (complexId !== null) {
      const exists = await tx.complex.count({ where: { id: complexId } });
      if (exists === 0) return "Complex not found";
    }
    await tx.store.update({ where: { id: storeId }, data: { complexId } });
    await recordAuditStrict(tx, {
      actorUserId: session.userId,
      actorRole: session.role,
      action: "store.set_complex",
      entityType: "Store",
      entityId: storeId,
      ip,
      detail: { channel: "portal", from: store.complexId, to: complexId },
    });
    return null;
  });
  if (result) return { error: result };

  revalidatePath("/dashboard/complexes");
  revalidatePath("/dashboard/stores");
  return { ok: true };
}
