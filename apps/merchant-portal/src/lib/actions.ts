"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { recordAuditStrict } from "@ride/db";
import { canTransitionOrder, type OrderStatus } from "@ride/db/lifecycle";
import { deliveryJobPush, pushTokensOfRidersNear } from "@ride/db/dispatch";
import { issueOtp, maskPhone, normaliseSaMobile, smsTransportFromEnv, SmsSendError, verifyOtp } from "@ride/db/otp";
import { signOutEverywhere as signOutEverywhereInDb } from "@ride/db/refresh";
import { prisma } from "./prisma";
import { endSession, sessionFor, startSession } from "./session";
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

const STATUS_MESSAGES: Record<string, { title: string; body: string }> = {
  CONFIRMED:        { title: "Order Confirmed ✅", body: "Your order has been confirmed by the store." },
  PREPARING:        { title: "Being Prepared 👨‍🍳", body: "The store is preparing your order." },
  READY_FOR_PICKUP: { title: "Ready for Pickup 📦", body: "Your order is ready and waiting for a rider." },
  CANCELLED:        { title: "Order Cancelled", body: "Sorry, the store was unable to accept your order." },
};

// ── Sign-in ─────────────────────────────────────────────────────────────────

export interface SignInState {
  step: "phone" | "code";
  /** Normalised, echoed into the second step's hidden field. */
  phone?: string;
  error?: string;
  notice?: string;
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
      const result = await issueOtp(prisma, phone, { sms, exemptFromCeiling: true });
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
  const result = await verifyOtp(prisma, phone, code);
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

/**
 * The two-step sign-in form's single action: `intent` is `send` (phone, or resend),
 * `verify` (phone and code) or `restart` (use a different number).
 */
export async function signIn(_prev: SignInState, formData: FormData): Promise<SignInState> {
  const intent = String(formData.get("intent") ?? "");
  if (intent === "restart") return { step: "phone" };

  const phone = normaliseSaMobile(String(formData.get("phone") ?? "").slice(0, 32));
  if (!phone) return { step: "phone", error: INVALID_PHONE };

  if (intent === "send") return sendCode(phone);
  if (intent === "verify") {
    const code = String(formData.get("code") ?? "").replace(/\s+/g, "");
    if (!/^\d{6}$/.test(code)) return { step: "code", phone, error: "Enter the 6-digit code from the SMS." };
    return checkCode(phone, code);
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
    select: {
      id: true,
      status: true,
      customerId: true,
      deliveryFee: true,
      customer: { select: { pushToken: true } },
      store: { select: { name: true, lat: true, lng: true } },
      delivery: { select: { id: true, status: true } },
    },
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
    const { count } = await tx.order.updateMany({
      where: { id: order.id, status: order.status },
      data: {
        status,
        ...(status === "CONFIRMED" ? { confirmedAt: now } : {}),
        ...(status === "PREPARING" ? { preparedAt: now } : {}),
        ...(status === "READY_FOR_PICKUP" ? { readyAt: now } : {}),
        ...(status === "CANCELLED" ? { cancelledAt: now, cancelledBy: "MERCHANT" } : {}),
      },
    });
    if (count === 0) return false;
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

  const msg = STATUS_MESSAGES[status];
  if (msg && order.customer.pushToken) {
    await sendPushToUser(order.customer.pushToken, msg.title, msg.body, { orderId: order.id, screen: "orders" });
  }

  // The store has said yes: tell the nearby riders who could take the job, the
  // same push the API sends (packages/db/src/dispatch.ts). Store and fee only.
  if (status === "CONFIRMED" && order.delivery?.status === "PENDING") {
    try {
      const tokens = await pushTokensOfRidersNear(prisma, order.store, { excludeUserId: order.customerId });
      if (tokens.length > 0) {
        const job = deliveryJobPush({ storeName: order.store.name, deliveryFee: order.deliveryFee });
        await sendPushToMany(tokens, job.title, job.body, { deliveryId: order.delivery.id, screen: "deliveries" });
      }
    } catch (error) {
      // The order is confirmed; a failed push must not tell the merchant otherwise.
      console.warn("[portal] rider push failed", { orderId: order.id, error: error instanceof Error ? error.message : String(error) });
    }
  }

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
