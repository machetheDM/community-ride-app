import { NextRequest } from "next/server";
import { recordAuditStrict } from "@ride/db";
import { prescriptionsEnabled } from "@ride/db/errands";
import { prisma } from "@/lib/prisma";
import { auditRefusals, requireViewer } from "@/lib/actor";
import { parseBody } from "@/lib/validate";
import { ok } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import { AppError, ConcealedRecordError, ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import { photoStore } from "@/lib/photo-store";
import { errandPhotoSchema, errandView, storeErrandPhoto } from "@/lib/errands";

/**
 * The customer's prescription photo, for the pharmacist to check (R10, ER-7). Behind
 * PHARMACY_PRESCRIPTIONS_ENABLED, off by default: off, this route does not exist (404).
 */
export const POST = withErrorHandler(async (req: NextRequest, ctx) => {
  if (!prescriptionsEnabled()) throw new NotFoundError("Route");
  const viewer = await requireViewer(req);
  const { id } = await ctx.params;
  const body = await parseBody(req, errandPhotoSchema);
  await auditRefusals(viewer, { action: "errand.script", entityType: "Errand", entityId: id }, async () => {
    const errand = await prisma.errand.findFirst({ where: { id, kind: "PHARMACY", customerId: viewer.userId }, select: { status: true, needsPrescription: true, scriptKey: true } });
    if (!errand) throw new ConcealedRecordError("Errand");
    if (!errand.needsPrescription || errand.status !== "REQUESTED" || errand.scriptKey) throw new ConflictError("This order takes no prescription now");
    const store = photoStore();
    if (!store) throw new AppError("Photos are not switched on here", 503, "PHOTOS_OFF");
    const saved = await storeErrandPhoto(store, id, body.image);
    if (!saved.ok) throw new ValidationError(saved.reason);
    await prisma.$transaction(async (tx) => {
      const moved = await tx.errand.updateMany({ where: { id, scriptKey: null, status: "REQUESTED" }, data: { scriptKey: saved.key } });
      if (moved.count !== 1) throw new ConflictError("A prescription was already sent");
      await recordAuditStrict(tx, { actorUserId: viewer.userId, actorRole: viewer.role, action: "errand.script", entityType: "Errand", entityId: id });
    });
  });
  return ok(await errandView(prisma, viewer, id));
});
