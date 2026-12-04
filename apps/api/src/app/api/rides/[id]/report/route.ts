import { NextRequest } from "next/server";
import { requireViewer } from "@/lib/actor";
import { created } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import { reportLimiter } from "@/lib/rate-limit";
import { parseBody, reportSchema } from "@/lib/validate";
import { fileReport } from "@/lib/reports";

/**
 * Reports the other side of a ride (threat model PL-4): its customer reports
 * the driver who accepted it, and that driver reports the customer. Anyone
 * else gets a 404, and the attempt is audited.
 */
export const POST = withErrorHandler(async (req: NextRequest, ctx) => {
  const viewer = await requireViewer(req);
  reportLimiter.hit(viewer.userId);
  const { id } = await ctx.params;
  const body = await parseBody(req, reportSchema);
  return created(await fileReport(viewer, "RIDE", id, body));
});
