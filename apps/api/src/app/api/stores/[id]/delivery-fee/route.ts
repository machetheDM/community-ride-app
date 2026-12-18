import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { ok } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import { NotFoundError } from "@/lib/errors";
import { deliveryQuoteQuerySchema, parseQuery } from "@/lib/validate";
import { deliveryFeeFor, itemDeliveryFee } from "@/lib/delivery";
import { loadItemDiscount } from "@/lib/delivery-pricing";

/**
 * What delivery will cost for a cart of `items` items (backlog R4): the store's
 * fee, the discount and the fee, so checkout shows the sum the server will charge
 * rather than working it out itself. Public, like the store page it belongs to;
 * placing the order works the fee out again, and never takes one from the client.
 */
export const GET = withErrorHandler(async (req: NextRequest, ctx) => {
  const { id } = await ctx.params;
  const { items } = parseQuery(req, deliveryQuoteQuerySchema);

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

  return ok(itemDeliveryFee(deliveryFeeFor(store), items, await loadItemDiscount(prisma)));
});
