import { NextRequest } from "next/server";
import { prescriptionsEnabled, rands } from "@ride/db/errands";
import { prisma } from "@/lib/prisma";
import { requireViewer } from "@/lib/actor";
import { ok } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import { loadErrandSettings } from "@/lib/errands";

/**
 * What the apps show before an errand (ADR 0017): the fees, the limit, the deposit share,
 * whether the partner pharmacy is open and whether prescriptions are accepted.
 * `feesPlaceholder` stays true until the owner sets the fee amounts.
 */
export const GET = withErrorHandler(async (req: NextRequest) => {
  await requireViewer(req);
  const settings = await loadErrandSettings(prisma);
  const pharmacy = await prisma.store.findFirst({
    where: { isPharmacy: true, isApproved: true },
    select: { id: true, name: true, isOpen: true, address: true, lat: true, lng: true },
    orderBy: { createdAt: "asc" },
  });
  return ok({
    shopperFeeBase: rands(settings.shopperFeeBaseCents),
    shopperFeeBigListStores: settings.bigListStores,
    shopperFeeBigListPercent: settings.bigListPercent,
    pharmacyServiceFee: rands(settings.pharmacyServiceFeeCents),
    orderLimit: rands(settings.orderLimitCents),
    depositPercent: settings.depositPercent,
    minCompletedJobs: settings.minCompletedJobs,
    feesPlaceholder: !settings.feesSetByOwner,
    pharmacy,
    prescriptionsAccepted: prescriptionsEnabled(),
  });
});
