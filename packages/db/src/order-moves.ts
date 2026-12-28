import { blockedWith } from "./blocks";
import { deliveryJobPush, pushTokensOfRidersNear, type RiderFinder } from "./dispatch";
import type { PushSender } from "./errand-alerts";
import type { Prisma, PrismaClient } from "./generated/prisma/index";
import type { OrderStatus } from "./lifecycle";
import { deliveryLostAlert, orderAlert, readyForRiderAlert, type OrderStep } from "./step-alerts";

/**
 * What the API and the portal must do the same way when a store's order moves: cancel it, and
 * tell whoever the next step waits on. Two copies had drifted: only one gave the stock back,
 * and neither told, or freed, the rider.
 */

/** What `ride.cancel_order` writes on the delivery it ends (migration 9l_cancel_order). */
export const CANCELLED_DELIVERY_REASON = "The order was cancelled";

/**
 * Cancels an order, returns its stock and ends its delivery, in one database function.
 * False when the order was no longer in `from`: nothing was changed.
 */
export async function cancelOrder(
  tx: Pick<Prisma.TransactionClient, "$queryRaw">,
  order: { id: string; from: OrderStatus; by: "CUSTOMER" | "MERCHANT" | "ADMIN"; reason?: string | null }
): Promise<boolean> {
  const rows = await tx.$queryRaw<{ done: boolean }[]>`
    SELECT ride.cancel_order(${order.id}, ${order.from}, ${order.by}, ${order.reason ?? null}) AS done`;
  return rows[0]?.done === true;
}

const ALERTED: readonly string[] = ["CONFIRMED", "PREPARING", "READY_FOR_PICKUP", "CANCELLED"] satisfies OrderStep[];

/**
 * Sends a step's alerts: the customer, the riders who could take a newly accepted job, and the
 * rider who holds it once it is ready or cancelled. Called after the commit, and never throws:
 * a push that fails must not undo, or report as failed, a step that has happened.
 */
export async function alertOrderStep(
  db: Pick<PrismaClient, "order" | "userBlock"> & RiderFinder,
  push: PushSender,
  orderId: string,
  step: OrderStatus,
  by: "CUSTOMER" | "MERCHANT" | "ADMIN" | "DELIVERY",
  onError: (message: string) => void = () => undefined
): Promise<void> {
  if (!ALERTED.includes(step)) return;
  try {
    const order = await db.order.findUnique({
      where: { id: orderId },
      select: {
        errandId: true,
        customerId: true,
        deliveryFee: true,
        customer: { select: { pushToken: true } },
        store: { select: { name: true, lat: true, lng: true } },
        delivery: {
          select: { id: true, status: true, failReason: true, pickedUpAt: true, rider: { select: { user: { select: { pushToken: true } } } } },
        },
      },
    });
    // An errand's delivery order has its own alerts, which say less (ER-14).
    if (!order || order.errandId) return;
    const { delivery } = order;
    const rider = delivery?.rider?.user.pushToken;

    if (by === "MERCHANT" || by === "ADMIN") {
      const said = orderAlert(step as OrderStep, { riderAssigned: delivery?.status === "ASSIGNED", by });
      await push.toUser(order.customer.pushToken, said.title, said.body, { orderId, screen: "orders" });
    }

    if (step === "CONFIRMED" && delivery?.status === "PENDING") {
      // The job is now on the riders' list: tell the nearby ones who could take it, store and
      // fee only (threat model DL-7).
      const tokens = await pushTokensOfRidersNear(db, order.store, {
        excludeUserIds: [order.customerId, ...(await blockedWith(db, order.customerId))],
      });
      if (tokens.length > 0) {
        const job = deliveryJobPush({ storeName: order.store.name, deliveryFee: order.deliveryFee });
        await push.toMany(tokens, job.title, job.body, { deliveryId: delivery.id, screen: "deliveries" });
      }
    } else if (step === "READY_FOR_PICKUP" && delivery?.status === "ASSIGNED" && rider) {
      const ready = readyForRiderAlert(order.store.name);
      await push.toUser(rider, ready.title, ready.body, { orderId, deliveryId: delivery.id, screen: "delivery" });
    } else if (step === "CANCELLED" && delivery?.failReason === CANCELLED_DELIVERY_REASON && rider) {
      const lost = deliveryLostAlert(delivery.pickedUpAt !== null);
      await push.toUser(rider, lost.title, lost.body, { screen: "deliveries" });
    }
  } catch (error) {
    onError(error instanceof Error ? error.message : String(error));
  }
}
