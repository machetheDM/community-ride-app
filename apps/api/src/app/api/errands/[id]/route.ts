import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireViewer } from "@/lib/actor";
import { ok } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import { ConcealedRecordError } from "@/lib/errors";
import { loadErrandFor, presentErrand, storeNamesFor } from "@/lib/errands";

/** One errand, as its customer or its shopper sees it; anyone else hears 404. */
export const GET = withErrorHandler(async (req: NextRequest, ctx) => {
  const viewer = await requireViewer(req);
  const { id } = await ctx.params;
  const found = await loadErrandFor(prisma, viewer, id);
  if (!found) throw new ConcealedRecordError("Errand");
  return ok(presentErrand(found.errand, found.relation, await storeNamesFor(prisma, [found.errand]), found));
});
