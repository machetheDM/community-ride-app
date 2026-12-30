/**
 * How the API worked out a delivery fee (backlog R4), as the portal shows it: the store's fee, the
 * number of items and the discount. Every number here comes from the server, from
 * a quote (`GET /api/stores/:id/delivery-fee`) or from the order it charged.
 */
export interface DeliveryFeeBreakdown {
  // Prisma's Decimal on the portal, which reads the database directly.
  baseFee: string | number | { toString(): string };
  items: number;
  discountPercent: number;
  /** The part for distance, added once; null on orders from before it was charged. */
  distanceFee?: string | number | { toString(): string } | null;
  fee: string | number | { toString(): string };
}

/** "R18" for whole rands, "R17.50" otherwise: the base reads like a price tag. */
function shortRands(value: DeliveryFeeBreakdown["baseFee"]): string {
  const n = Number(String(value));
  return Number.isInteger(n) ? `R${n}` : `R${n.toFixed(2)}`;
}

/** The sum as the customer reads it: "R18 × 3 items, 45% off + R5 for distance = R34.70". */
export function deliveryFeeSum(b: DeliveryFeeBreakdown): string {
  const items = `${b.items} item${b.items === 1 ? "" : "s"}`;
  const off = b.discountPercent > 0 ? `, ${Number(b.discountPercent.toFixed(2))}% off` : "";
  const far = b.distanceFee && Number(String(b.distanceFee)) > 0 ? ` + ${shortRands(b.distanceFee)} for distance` : "";
  return `${shortRands(b.baseFee)} × ${items}${off}${far} = R${Number(String(b.fee)).toFixed(2)}`;
}

/**
 * The breakdown an order carries, or null for an order placed before the fee
 * grew with the items, which has only its fee.
 */
export function orderFeeBreakdown(order: {
  deliveryFee: string | number | { toString(): string };
  deliveryBaseFee?: string | number | { toString(): string } | null;
  deliveryItemCount?: number | null;
  deliveryDiscountPercent?: number | null;
  deliveryDistanceFee?: string | number | { toString(): string } | null;
}): DeliveryFeeBreakdown | null {
  if (order.deliveryBaseFee == null || order.deliveryItemCount == null || order.deliveryDiscountPercent == null) {
    return null;
  }
  return {
    baseFee: order.deliveryBaseFee,
    items: order.deliveryItemCount,
    discountPercent: order.deliveryDiscountPercent,
    distanceFee: order.deliveryDistanceFee,
    fee: order.deliveryFee,
  };
}

/** The sum for an order's fee, or null when the order has no breakdown. */
export function orderFeeSum(order: Parameters<typeof orderFeeBreakdown>[0]): string | null {
  const breakdown = orderFeeBreakdown(order);
  return breakdown ? deliveryFeeSum(breakdown) : null;
}
