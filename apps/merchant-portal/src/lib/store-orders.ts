import type { Prisma } from "@ride/db";

/** Order states as the person behind the counter says them. */
export const ORDER_LABEL: Record<string, string> = {
  PENDING: "New",
  CONFIRMED: "Accepted",
  PREPARING: "Preparing",
  READY_FOR_PICKUP: "Ready for pickup",
  OUT_FOR_DELIVERY: "With a rider",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

/** Orders still on the go, in the order they move. */
export const ACTIVE_STATUSES = ["PENDING", "CONFIRMED", "PREPARING", "READY_FOR_PICKUP", "OUT_FOR_DELIVERY"] as const;
/** Orders waiting on the store itself. */
export const WAITING_STATUSES = ["PENDING", "CONFIRMED", "PREPARING"] as const;

/**
 * Which orders are this merchant's own sales. Every figure and list on the store pages reads
 * through here, so a rule about what counts is changed once. The merchant id is the
 * session's, from the database; `storeId` only narrows it and can never widen it.
 *
 * An errand's delivery order is never one of them (ADR 0017). It names the store or pharmacy
 * only as the place the rider collects from: the store did not sell it and must not move it.
 */
export function ownOrders(merchantId: string, storeId?: string): Prisma.OrderWhereInput {
  return { errandId: null, store: { merchantId, ...(storeId ? { id: storeId } : {}) } };
}

/** A product's first approved photo, the one customers see on the menu. */
export const firstPhoto = { where: { status: "APPROVED" }, orderBy: { position: "asc" }, take: 1, select: { id: true } } satisfies Prisma.Product$photosArgs;
