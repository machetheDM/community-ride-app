import { NextRequest } from "next/server";
import { recordAuditStrict } from "@ride/db";
import { dispatchErrand, packRefusal } from "@ride/db/errands";
import { newErrandHandoverCode } from "@ride/db/errand-ops";
import { prisma } from "@/lib/prisma";
import { auditRefusals, requireViewer } from "@/lib/actor";
import { ok } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import { ConcealedRecordError, ConflictError } from "@/lib/errors";
import { errandView, isApprovedShopper } from "@/lib/errands";
import { alertErrand } from "@/lib/errand-alerts";

/**
 * The shopper has packed the bags. Every line must be decided and every store bought from
 * must have its till slip (ER-4). The errand's delivery order and delivery are made in the
 * same transaction (`ride.dispatch_errand`), and riders see it in the ordinary list.
 */
export const POST = withErrorHandler(async (req: NextRequest, ctx) => {
  const viewer = await requireViewer(req, "ERRAND_AGENT");
  const { id } = await ctx.params;
  await auditRefusals(viewer, { action: "errand.pack", entityType: "Errand", entityId: id }, () =>
    prisma.$transaction(async (tx) => {
      const errand = await tx.errand.findFirst({
        where: { id, kind: "SHOPPER", payeeUserId: viewer.userId },
        select: { items: { select: { storeId: true, status: true, pricePaid: true } }, slips: { select: { storeId: true } } },
      });
      if (!errand || !(await isApprovedShopper(tx, viewer))) throw new ConcealedRecordError("Errand");
      const refusal = packRefusal(errand.items, errand.slips.map((s) => s.storeId));
      if (refusal) throw new ConflictError(refusal);
      const moved = await tx.errand.updateMany({ where: { id, status: "DEPOSIT_CONFIRMED" }, data: { status: "PACKED", packedAt: new Date() } });
      if (moved.count !== 1) throw new ConflictError("This errand is not being shopped");
      const { orderId } = await dispatchErrand(tx, id, newErrandHandoverCode());
      await recordAuditStrict(tx, { actorUserId: viewer.userId, actorRole: viewer.role, action: "errand.pack", entityType: "Errand", entityId: id, detail: { orderId } });
    })
  );
  await alertErrand(id, "PACKED");
  return ok(await errandView(prisma, viewer, id));
});
