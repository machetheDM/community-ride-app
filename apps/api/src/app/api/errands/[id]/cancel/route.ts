import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { auditRefusals, requireViewer } from "@/lib/actor";
import { ok } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import { ConcealedRecordError, ConflictError } from "@/lib/errors";
import { errandView } from "@/lib/errands";
import { recordAuditStrict } from "@ride/db";
import { photoStore } from "@/lib/photo-store";
import { alertErrand } from "@/lib/errand-alerts";

/**
 * The customer cancels, before the payee has confirmed the deposit. After it, money has
 * moved, and support settles it with both sides.
 */
export const POST = withErrorHandler(async (req: NextRequest, ctx) => {
  const viewer = await requireViewer(req);
  const { id } = await ctx.params;
  await auditRefusals(viewer, { action: "errand.cancel", entityType: "Errand", entityId: id }, async () => {
    const errand = await prisma.errand.findFirst({ where: { id, customerId: viewer.userId }, select: { id: true } });
    if (!errand) throw new ConcealedRecordError("Errand");
    await prisma.$transaction(async (tx) => {
      const moved = await tx.errand.updateMany({
        where: { id, customerId: viewer.userId, status: { in: ["REQUESTED", "ACCEPTED"] } },
        // A cancelled pharmacy order's text is not kept (question 25: we keep only what delivery and fees need).
        data: { status: "CANCELLED", cancelledAt: new Date(), requestEnc: null },
      });
      if (moved.count !== 1) throw new ConflictError("The deposit is confirmed; contact support to cancel");
      await recordAuditStrict(tx, { actorUserId: viewer.userId, actorRole: viewer.role, action: "errand.cancel", entityType: "Errand", entityId: id });
    });
    // A cancelled order's script photo is not kept (the pharmacy keeps prescription records).
    const sent = await prisma.errand.findUnique({ where: { id }, select: { scriptKey: true } });
    if (sent?.scriptKey) {
      await photoStore()?.remove(sent.scriptKey);
      await prisma.errand.updateMany({ where: { id, scriptKey: sent.scriptKey }, data: { scriptKey: null } });
    }
  });
  await alertErrand(id, "CANCELLED");
  return ok(await errandView(prisma, viewer, id));
});
