import { NextRequest } from "next/server";
import { loadDistanceSteps } from "@ride/db/delivery-distance";
import { prisma } from "@/lib/prisma";
import { ok } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import { NotFoundError } from "@/lib/errors";
import { deliveryQuoteQuerySchema, deliveryQuoteSchema, parseBody, parseQuery } from "@/lib/validate";
import { deliveryFeeFor, itemDeliveryFee, priceDistance } from "@/lib/delivery";
import { loadItemDiscount } from "@/lib/delivery-pricing";

/**
 * What delivery will cost for a cart of `items` items (backlog R4), and to where: the store's fee, the
 * discount, the extra for distance and the fee, so checkout shows the sum the server will charge rather
 * than working it out itself. Public, like the store page it belongs to; placing the order works the
 * fee out again.
 */
async function quote(id: string, items: number, point: { lat: number; lng: number } | null) {
  const store = await prisma.store.findFirst({
    where: { id, isApproved: true },
    select: {
      deliveryFee: true,
      lat: true,
      lng: true,
      complex: { select: { deliveryFee: true, deliveryRadiusKm: true, lat: true, lng: true, isActive: true } },
    },
  });
  if (!store) throw new NotFoundError("Store");
  const [steps, discount] = await Promise.all([loadDistanceSteps(prisma), loadItemDiscount(prisma)]);
  const distance = point ? priceDistance(store, point, steps) : null;
  return ok({ ...itemDeliveryFee(deliveryFeeFor(store), items, discount, distance?.fee), distance, rule: steps });
}

/** Before a place is chosen, and what app builds from before the distance fee ask. */
export const GET = withErrorHandler(async (req: NextRequest, ctx) => {
  const { id } = await ctx.params;
  return quote(id, parseQuery(req, deliveryQuoteQuerySchema).items, null);
});

/** With the place in the body: in an address it would be kept in the request log. */
export const POST = withErrorHandler(async (req: NextRequest, ctx) => {
  const { id } = await ctx.params;
  const { items, lat, lng } = await parseBody(req, deliveryQuoteSchema);
  return quote(id, items, lat === undefined || lng === undefined ? null : { lat, lng });
});
