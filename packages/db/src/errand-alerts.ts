import { blockedWith } from "./blocks";
import { DISPATCH_PUSH_LIMIT, deliveryJobPush, pushTokensOfRidersNear, type RiderFinder } from "./dispatch";
import type { Prisma, PrismaClient } from "./generated/prisma/index";

/**
 * Who hears that an errand's next step has started, and in what words (ADR 0017, ER-14). The
 * owner asked for a push whenever the next step of a request starts. Shared by the API and the
 * portal, because the pharmacy's steps happen in the portal and the Errand Agent's in the app.
 *
 * A push is read on a lock screen by whoever is near the phone, so no text here names an item,
 * a person or a bank, or says that an order is from a pharmacy (POPIA s26): a pharmacy's order
 * is "your order" to the customer and "sealed order" to a rider.
 */

export type ErrandEvent =
  /** A list or an order was sent. */
  | "SENT"
  | "TAKEN"
  | "PRICED"
  | "OVER_LIMIT"
  | "APPROVED"
  | "DECLINED"
  | "CALL_REQUIRED"
  | "REPLY"
  | "DEPOSIT_CONFIRMED"
  | "QUESTION"
  | "ANSWER"
  | "PACKED"
  | "DELIVERED"
  | "DELIVERY_FAILED"
  | "CANCELLED"
  | "CLOSED";

/** RIDER is the one who held the job when it was closed; RIDERS are those who could take it. */
type Audience = "CUSTOMER" | "PAYEE" | "AGENTS" | "RIDERS" | "RIDER";
export interface ErrandAlert {
  to: Audience;
  title: string;
  body: string;
}

export interface AlertFacts {
  kind: "SHOPPER" | "PHARMACY";
  /** Whether a deposit has been worked out. */
  depositSet: boolean;
  shopperFee: string;
  deliveryFee: string;
  storeName: string;
  depositReturnDue: boolean;
}

/** The alerts for one event. Riders are only ever told once the bags are ready. */
export function alertsFor(event: ErrandEvent, e: AlertFacts): ErrandAlert[] {
  const list = e.kind === "SHOPPER";
  const customer = (title: string, body: string): ErrandAlert => ({ to: "CUSTOMER", title, body });
  const payee = (title: string, body: string): ErrandAlert => ({ to: "PAYEE", title, body });
  const payDeposit = customer("Pay the deposit to start", "Open the app to see how much, and the account to pay it into.");
  switch (event) {
    case "SENT":
      return list
        ? [{ to: "AGENTS", title: "A new shopping list is waiting", body: `Shopping fee R${e.shopperFee}. Open the app to take it.` }]
        : [payee("A new order is waiting", "Open the portal to see it.")];
    case "TAKEN":
      return e.depositSet
        ? [payDeposit]
        : [customer("An Errand Agent has your list", "They are pricing some items first. We will tell you when to pay the deposit.")];
    case "PRICED":
    case "APPROVED":
      return [payDeposit];
    case "OVER_LIMIT":
      return [customer("Your list is over the limit", "Cancel it in the app and send a smaller one.")];
    case "DECLINED":
      return [customer("Your order could not be taken", "Open the app to see why.")];
    case "CALL_REQUIRED":
      return [customer("Please keep your phone near", "We need to speak to you about your order before it goes on.")];
    case "REPLY":
      return [customer("You have a reply", "Open your order in the app to read it.")];
    case "DEPOSIT_CONFIRMED":
      return [customer("Your deposit has arrived", list ? "Your Errand Agent is starting to shop." : "Your order is being prepared.")];
    case "QUESTION":
      return [customer("Your Errand Agent has a question", "Answer it in the app so they can carry on shopping.")];
    case "ANSWER":
      return [payee("The customer answered", "Open the list to carry on.")];
    case "PACKED": {
      const job = deliveryJobPush({ storeName: list ? e.storeName : "Sealed order", deliveryFee: e.deliveryFee });
      return [
        { to: "RIDERS", ...job },
        customer("Ready, and waiting for a rider", "Your handover code is in the app. Give it to the rider at the door."),
      ];
    }
    case "DELIVERED":
      return [
        customer("Delivered", "Open the app to see what is left to pay, and where."),
        payee("Delivered", "Confirm the rest in the app once it is in your account."),
      ];
    case "DELIVERY_FAILED":
      return [
        customer("Delivery problem", "The rider could not deliver. Our team will settle it with you."),
        payee("Delivery problem", "The rider could not deliver. Our team will settle it with you."),
      ];
    case "CANCELLED":
      return [payee("An order was cancelled", "The customer cancelled before the deposit. There is nothing more to do.")];
    case "CLOSED":
      return [
        customer(
          "Our team closed your order",
          e.depositReturnDue ? "Your deposit is to be returned to you by the person you paid. Open the app to read more." : "Open the app to read why."
        ),
        payee("Our team closed an order", e.depositReturnDue ? "Return the customer's deposit. Open the app to read more." : "There is nothing more to do."),
        { to: "RIDER", title: "This delivery was closed", body: "Our team closed it. Speak to them before you go on; you are free for other work." },
      ];
  }
}

type Data = Record<string, unknown>;
export interface PushSender {
  toUser(token: string | null | undefined, title: string, body: string, data?: Data): Promise<number>;
  toMany(tokens: (string | null | undefined)[], title: string, body: string, data?: Data): Promise<number>;
}

/** What `ride.close_errand_delivery` writes on a delivery it ends (migration 9k_errands). */
const CLOSED_DELIVERY_REASON = "Closed by our team";

type AlertDb = Pick<PrismaClient, "errand" | "store" | "user" | "userBlock"> & RiderFinder;

/** Approved Errand Agents who can take a list: an account to be paid into, and a phone to push to. */
async function agentTokens(db: AlertDb, customerId: string): Promise<string[]> {
  const where: Prisma.UserWhereInput = {
    role: "ERRAND_AGENT",
    isActive: true,
    // Nobody the customer has a block with either way (ADR 0021).
    id: { notIn: [customerId, ...(await blockedWith(db, customerId))] },
    pushToken: { not: null },
    shopperProfile: { isApproved: true },
    payeeAccount: { isNot: null },
  };
  const agents = await db.user.findMany({ where, select: { pushToken: true }, orderBy: { createdAt: "asc" }, take: DISPATCH_PUSH_LIMIT });
  return agents.flatMap((a) => (a.pushToken ? [a.pushToken] : []));
}

/**
 * Sends an event's alerts. Called after the step has committed, and never throws: an alert that
 * fails must not undo, or report as failed, a step that has happened. `onError` gets the reason.
 */
export async function errandAlert(
  db: AlertDb,
  push: PushSender,
  errandId: string,
  event: ErrandEvent,
  onError: (message: string) => void = () => undefined
): Promise<void> {
  try {
    const errand = await db.errand.findUnique({
      where: { id: errandId },
      select: {
        kind: true,
        customerId: true,
        pickupStoreId: true,
        depositDue: true,
        shopperFee: true,
        deliveryFee: true,
        depositReturnDue: true,
        customer: { select: { pushToken: true } },
        payee: { select: { pushToken: true } },
        order: { select: { delivery: { select: { id: true, failReason: true, rider: { select: { user: { select: { pushToken: true } } } } } } } },
      },
    });
    if (!errand) return;
    const store = await db.store.findUnique({ where: { id: errand.pickupStoreId }, select: { name: true, lat: true, lng: true } });
    const data = { errandId, screen: "errand" };
    const alerts = alertsFor(event, {
      kind: errand.kind,
      depositSet: errand.depositDue !== null,
      shopperFee: errand.shopperFee.toFixed(2),
      deliveryFee: errand.deliveryFee.toFixed(2),
      storeName: store?.name ?? "Store",
      depositReturnDue: errand.depositReturnDue,
    });
    for (const alert of alerts) {
      if (alert.to === "CUSTOMER") await push.toUser(errand.customer.pushToken, alert.title, alert.body, data);
      else if (alert.to === "PAYEE") {
        if (errand.payee) await push.toUser(errand.payee.pushToken, alert.title, alert.body, data);
      } else if (alert.to === "RIDER") {
        // Only a rider the close took the job from; one who had already failed it knows.
        const held = errand.order?.delivery;
        if (held?.rider && held.failReason === CLOSED_DELIVERY_REASON) await push.toUser(held.rider.user.pushToken, alert.title, alert.body, { screen: "deliveries" });
      } else if (alert.to === "AGENTS") {
        const tokens = await agentTokens(db, errand.customerId);
        if (tokens.length > 0) await push.toMany(tokens, alert.title, alert.body, { screen: "errands" });
      } else if (store && errand.order?.delivery) {
        const tokens = await pushTokensOfRidersNear(db, store, {
          excludeUserIds: [errand.customerId, ...(await blockedWith(db, errand.customerId))],
        });
        if (tokens.length > 0) await push.toMany(tokens, alert.title, alert.body, { deliveryId: errand.order.delivery.id, screen: "deliveries" });
      }
    }
  } catch (error) {
    onError(error instanceof Error ? error.message : String(error));
  }
}
