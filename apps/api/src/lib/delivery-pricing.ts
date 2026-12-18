import type { Prisma } from "@ride/db";
import { DELIVERY_PRICING_NAME, itemDiscountFrom, type ItemDiscountSteps } from "@/lib/delivery";

/**
 * The delivery item discount from the active "Delivery" pricing row (backlog R4).
 *
 * Takes the client to read with, so the order route reads it inside its
 * transaction and a quote reads it on its own. No active row means the approved
 * defaults, the same rule `loadPricingPolicy` follows for rides: an order that
 * cannot be priced is an order that cannot be placed.
 */
export async function loadItemDiscount(db: Pick<Prisma.TransactionClient, "pricingConfig">): Promise<ItemDiscountSteps> {
  const row = await db.pricingConfig.findFirst({
    where: { name: DELIVERY_PRICING_NAME, isActive: true },
    select: { itemDiscountTwoPercent: true, itemDiscountStepPercent: true, itemDiscountMaxPercent: true },
  });
  return itemDiscountFrom(row);
}
