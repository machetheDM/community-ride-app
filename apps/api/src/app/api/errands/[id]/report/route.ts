import { NextRequest } from "next/server";
import { requireViewer } from "@/lib/actor";
import { created } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import { reportLimiter } from "@/lib/rate-limit";
import { jobReportSchema, parseBody } from "@/lib/validate";
import { fileJobReport } from "@/lib/reports";

/**
 * Reports someone on a shopping list or a pharmacy order: whoever took it, or the rider; for the Errand Agent, the customer
 * (ADR 0021). Anyone else gets a 404, and the attempt is audited.
 */
export const POST = withErrorHandler(async (req: NextRequest, ctx) => {
  const viewer = await requireViewer(req);
  reportLimiter.hit(viewer.userId);
  const { id } = await ctx.params;
  const body = await parseBody(req, jobReportSchema);
  return created(await fileJobReport(viewer, "ERRAND", id, body));
});
