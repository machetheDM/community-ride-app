import { NextRequest } from "next/server";
import { requireViewer } from "@/lib/actor";
import { endBlock } from "@/lib/blocks";
import { withErrorHandler } from "@/lib/handler";
import { ok } from "@/lib/response";

/** Unblocks someone the caller blocked. */
export const POST = withErrorHandler(async (req: NextRequest, ctx) => {
  const viewer = await requireViewer(req);
  const { id } = await ctx.params;
  await endBlock(viewer, id);
  return ok({ ended: true });
});
