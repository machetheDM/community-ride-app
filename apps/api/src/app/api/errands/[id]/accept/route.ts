import { NextRequest } from "next/server";
import { blockedWith } from "@ride/db/blocks";
import { prisma } from "@/lib/prisma";
import { auditRefusals, requireViewer } from "@/lib/actor";
import { ok } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import { AuthorizationError, ConcealedRecordError, ConflictError } from "@/lib/errors";
import { errandView } from "@/lib/errands";
import { recordAuditStrict } from "@ride/db";
import { isApprovedShopper } from "@/lib/errands";
import { joiningFeeRefusal } from "@/lib/membership";
import { pauseRefusal } from "@/lib/group-trips";
import { requireTerms } from "@/lib/start-job";
import { alertErrand } from "@/lib/errand-alerts";

/**
 * An approved shopper takes a list. They need their bank account saved first: the
 * customer pays the deposit straight to it (ADR 0017). A conditional write on REQUESTED
 * with no payee, so two shoppers cannot both take one list.
 */
export const POST = withErrorHandler(async (req: NextRequest, ctx) => {
  const viewer = await requireViewer(req, "ERRAND_AGENT");
  const { id } = await ctx.params;
  await auditRefusals(viewer, { action: "errand.accept", entityType: "Errand", entityId: id }, async () => {
    if (!(await isApprovedShopper(prisma, viewer))) throw new ConcealedRecordError("Errand");
    const account = await prisma.payeeAccount.findUnique({ where: { userId: viewer.userId }, select: { userId: true } });
    if (!account) throw new ConflictError("Save your bank account first: customers pay the deposit straight to it");
    // An Errand Agent works only once their joining fee is paid, as drivers and riders (OC-3).
    const unpaid = await joiningFeeRefusal(viewer.userId);
    if (unpaid) throw new ConflictError(unpaid);
    await prisma.$transaction(async (tx) => {
      // The rule every operator works under: over the R500 limit, or held by an admin over a
      // report, they take no new work until it is settled.
      const paused = await pauseRefusal(tx, viewer.userId);
      if (paused) throw new AuthorizationError(paused);
      await requireTerms(viewer.userId, tx);
      const moved = await tx.errand.updateMany({
        where: { id, kind: "SHOPPER", status: "REQUESTED", payeeUserId: null, // A block answers as a lost race does: it is never told to the person blocked (MS-5).
          customerId: { notIn: [viewer.userId, ...(await blockedWith(tx, viewer.userId))] } },
        data: { status: "ACCEPTED", payeeUserId: viewer.userId, acceptedAt: new Date() },
      });
      if (moved.count !== 1) throw new ConflictError("Another shopper took this list, or it was cancelled");
      await recordAuditStrict(tx, { actorUserId: viewer.userId, actorRole: viewer.role, action: "errand.accept", entityType: "Errand", entityId: id });
    });
  });
  await alertErrand(id, "TAKEN");
  return ok(await errandView(prisma, viewer, id));
});
