import { NextRequest } from "next/server";
import { ESTIMATE_NOTICE, distinctStores, limitRefusal, listDepositCents, rands, shopperFeeCents } from "@ride/db/errands";
import { prisma } from "@/lib/prisma";
import { requireViewer } from "@/lib/actor";
import { parseBody } from "@/lib/validate";
import { ok } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import { estimateFor, errandQuoteSchema, loadErrandSettings } from "@/lib/errands";
import { checkListStores, errandDeliveryFee } from "@/lib/errand-create";

/**
 * The deposit estimate for a list before it is sent (R9 step 1).
 *
 * Answers totals and the positions of lines with no price, never a price per line: store
 * prices are never published as a list (threat model ER-3). Per-line estimates appear only
 * inside the customer's own errand.
 */
export const POST = withErrorHandler(async (req: NextRequest) => {
  await requireViewer(req, "CUSTOMER");
  const body = await parseBody(req, errandQuoteSchema);
  const complex = await checkListStores(prisma, body.complexId, body.items);
  const settings = await loadErrandSettings(prisma);
  const estimate = await estimateFor(prisma, body.items);
  // Null while a line has no price: the agent prices it first, and a deposit is never R0.
  const deposit = listDepositCents(estimate.lines, settings.depositPercent);
  const { lat, lng } = body;
  const delivery = await errandDeliveryFee(prisma, { ...complex, complex }, lat === undefined || lng === undefined ? null : { lat, lng });
  const shopperFee = shopperFeeCents(settings, distinctStores(body.items).length);
  return ok({
    goodsEstimate: rands(estimate.goodsCents),
    unpricedLines: estimate.lines.flatMap((l, i) => (l.estimateCents === null ? [i] : [])),
    depositDue: deposit === null ? null : rands(deposit),
    shopperFee: rands(shopperFee),
    deliveryFee: delivery.fee,
    distance: delivery.distance,
    rule: delivery.rule,
    overLimit: limitRefusal(estimate.goodsCents, settings),
    notice: ESTIMATE_NOTICE,
  });
});
