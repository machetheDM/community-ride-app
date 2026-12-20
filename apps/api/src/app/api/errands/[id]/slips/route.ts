import { NextRequest } from "next/server";
import { recordAuditStrict } from "@ride/db";
import { prisma } from "@/lib/prisma";
import { auditRefusals, requireViewer } from "@/lib/actor";
import { parseBody } from "@/lib/validate";
import { ok } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import { AppError, ConcealedRecordError, ConflictError, ValidationError } from "@/lib/errors";
import { photoStore } from "@/lib/photo-store";
import { errandPhotoSchema, errandView, isApprovedShopper, storeErrandPhoto } from "@/lib/errands";

/** The shopper photographs a store's till slip; the customer sees each one (ER-4). */
export const POST = withErrorHandler(async (req: NextRequest, ctx) => {
  const viewer = await requireViewer(req, "ERRAND_AGENT");
  const { id } = await ctx.params;
  const body = await parseBody(req, errandPhotoSchema);
  await auditRefusals(viewer, { action: "errand.slip", entityType: "Errand", entityId: id }, async () => {
    const errand = await prisma.errand.findFirst({
      where: { id, kind: "SHOPPER", payeeUserId: viewer.userId },
      select: { status: true, items: { select: { storeId: true } } },
    });
    if (!errand || !(await isApprovedShopper(prisma, viewer))) throw new ConcealedRecordError("Errand");
    if (errand.status !== "DEPOSIT_CONFIRMED") throw new ConflictError("Slips are added while shopping");
    if (!body.storeId || !errand.items.some((i) => i.storeId === body.storeId)) throw new ValidationError("Say which store on the list this slip is from");
    const store = photoStore();
    if (!store) throw new AppError("Photos are not switched on here", 503, "PHOTOS_OFF");
    const saved = await storeErrandPhoto(store, id, body.image);
    if (!saved.ok) throw new ValidationError(saved.reason);
    await prisma.$transaction(async (tx) => {
      const slip = await tx.errandSlip.create({ data: { errandId: id, storeId: body.storeId as string, photoKey: saved.key }, select: { id: true } });
      await recordAuditStrict(tx, { actorUserId: viewer.userId, actorRole: viewer.role, action: "errand.slip", entityType: "Errand", entityId: id, detail: { slipId: slip.id } });
    });
  });
  return ok(await errandView(prisma, viewer, id));
});
