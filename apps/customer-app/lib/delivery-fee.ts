/**
 * How the server worked out a delivery fee (backlog R4): the store's fee, the
 * number of items and the discount. Every number here comes from the server, from
 * a quote (`GET /api/stores/:id/delivery-fee`) or from the order it charged.
 */
export interface DeliveryFeeBreakdown {
  baseFee: string | number;
  items: number;
  discountPercent: number;
  fee: string | number;
}

/** "R18" for whole rands, "R17.50" otherwise: the base reads like a price tag. */
function shortRands(value: string | number): string {
  const n = Number(value);
  return Number.isInteger(n) ? `R${n}` : `R${n.toFixed(2)}`;
}

/** The sum as the customer reads it: "R18 × 3 items, 45% off = R29.70". */
export function deliveryFeeSum(b: DeliveryFeeBreakdown): string {
  const items = `${b.items} item${b.items === 1 ? "" : "s"}`;
  const off = b.discountPercent > 0 ? `, ${Number(b.discountPercent.toFixed(2))}% off` : "";
  return `${shortRands(b.baseFee)} × ${items}${off} = R${Number(b.fee).toFixed(2)}`;
}

/**
 * The breakdown an order carries, or null for an order placed before the fee
 * grew with the items, which has only its fee.
 */
export function orderFeeBreakdown(order: {
  deliveryFee: string | number;
  deliveryBaseFee?: string | number | null;
  deliveryItemCount?: number | null;
  deliveryDiscountPercent?: number | null;
}): DeliveryFeeBreakdown | null {
  if (order.deliveryBaseFee == null || order.deliveryItemCount == null || order.deliveryDiscountPercent == null) {
    return null;
  }
  return {
    baseFee: order.deliveryBaseFee,
    items: order.deliveryItemCount,
    discountPercent: order.deliveryDiscountPercent,
    fee: order.deliveryFee,
  };
}

/** The sum for an order's fee, or null when the order has no breakdown. */
export function orderFeeSum(order: Parameters<typeof orderFeeBreakdown>[0]): string | null {
  const breakdown = orderFeeBreakdown(order);
  return breakdown ? deliveryFeeSum(breakdown) : null;
}
