import { deliveryAlert } from "@ride/db/step-alerts";
import { ACTIVE_DELIVERY_STATUSES } from "@/lib/delivery";
import { haversineKm } from "@/lib/geo";
import { logger } from "@/lib/logger";
import { sendPushToUser } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";

/**
 * "Your rider is there to collect" and "Your rider is almost there": the two delivery steps
 * nobody taps a button for. Fired from the rider's own position updates, like the driver's
 * arrival alert (`arrival.ts`), but from straight-line distance only, so it never makes a
 * billed Maps call.
 */

/** Inside this, the rider is at the store. Wider than a building, since phone GPS drifts. */
const PICKUP_KM = 0.15;
/** A scooter covers this in about a minute: time to find the code and walk to the gate. */
const DOOR_KM = 0.4;

/**
 * Alerts already sent, by delivery and step. Process-local, like `arrival.ts`: with N instances
 * a customer could hear a step up to N times, which is better than a database write on every
 * position. Bounded, oldest dropped first.
 */
const told = new Set<string>();
const MAX_TOLD = 5_000;

/** Called after a rider reports a position. Never throws: the position update must succeed. */
export async function maybeNotifyRiderNear(riderId: string, position: { lat: number; lng: number }): Promise<void> {
  try {
    const delivery = await prisma.delivery.findFirst({
      where: { riderId, status: { in: [...ACTIVE_DELIVERY_STATUSES] }, order: { status: { not: "CANCELLED" } } },
      select: {
        id: true,
        status: true,
        orderId: true,
        order: {
          select: {
            errandId: true,
            deliveryLat: true,
            deliveryLng: true,
            store: { select: { lat: true, lng: true } },
            customer: { select: { pushToken: true } },
          },
        },
      },
      orderBy: { assignedAt: "desc" },
    });
    if (!delivery?.order.customer.pushToken) return;

    const { order } = delivery;
    const collecting = delivery.status === "ASSIGNED";
    const step = collecting ? "AT_PICKUP" : "NEAR_DOOR";
    const target = collecting ? order.store : { lat: order.deliveryLat, lng: order.deliveryLng };
    // 0,0 was the old app's "no point", not a place.
    if (!target.lat || !target.lng) return;
    if (haversineKm(position, target) > (collecting ? PICKUP_KM : DOOR_KM)) return;

    const key = `${delivery.id}:${step}`;
    if (told.has(key)) return;
    if (told.size >= MAX_TOLD) told.delete(told.values().next().value as string);
    // Marked before sending, so a failed send does not repeat on the next position.
    told.add(key);

    const said = deliveryAlert(step);
    await sendPushToUser(
      order.customer.pushToken,
      said.title,
      said.body,
      order.errandId ? { errandId: order.errandId, screen: "errand" } : { orderId: delivery.orderId, screen: "orders" }
    );
  } catch (error) {
    logger.warn("[rider-near] check failed", { riderId, error: error instanceof Error ? error.message : String(error) });
  }
}

/** Test-only hook, mirroring the other process-local stores. */
export function __resetRiderNear(): void {
  told.clear();
}
