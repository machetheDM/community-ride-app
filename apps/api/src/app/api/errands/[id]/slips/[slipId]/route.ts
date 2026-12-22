import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireViewer } from "@/lib/actor";
import { withErrorHandler } from "@/lib/handler";
import { ConcealedRecordError } from "@/lib/errors";
import { photoStore } from "@/lib/photo-store";
import { loadErrandFor, photoResponse } from "@/lib/errands";

/** A till slip, to the errand's customer and its shopper only. */
export const GET = withErrorHandler(async (req: NextRequest, ctx) => {
  const viewer = await requireViewer(req);
  const { id, slipId } = await ctx.params;
  const found = await loadErrandFor(prisma, viewer, id);
  // A shopper only browsing an open list has no business with its slips (there are none yet anyway).
  if (!found || (found.relation === "SHOPPER" && found.errand.payeeUserId !== viewer.userId)) throw new ConcealedRecordError("Slip");
  const slip = await prisma.errandSlip.findFirst({ where: { id: slipId, errandId: id }, select: { photoKey: true } });
  const store = photoStore();
  const bytes = slip && store ? await store.get(slip.photoKey) : null;
  if (!bytes) throw new ConcealedRecordError("Slip");
  return photoResponse(bytes);
});
