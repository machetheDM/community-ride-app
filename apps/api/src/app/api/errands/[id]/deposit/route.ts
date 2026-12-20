import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { auditRefusals, requireViewer } from "@/lib/actor";
import { ok } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import { ConcealedRecordError, ConflictError } from "@/lib/errors";
import { errandView } from "@/lib/errands";
import { confirmDeposit } from "@ride/db/errand-ops";

/** The shopper confirms the deposit reached their own account (ADR 0017, ER-2). The pharmacy confirms in the portal. */
export const POST = withErrorHandler(async (req: NextRequest, ctx) => {
  const viewer = await requireViewer(req, "RIDER");
  const { id } = await ctx.params;
  await auditRefusals(viewer, { action: "errand.deposit.confirm", entityType: "Errand", entityId: id }, async () => {
    const result = await confirmDeposit(prisma, viewer, id);
    if (!result.ok) throw new ConflictError(result.error);
  });
  return ok(await errandView(prisma, viewer, id));
});
