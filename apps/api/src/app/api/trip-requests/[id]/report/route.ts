import { NextRequest } from "next/server";
import { requireViewer } from "@/lib/actor";
import { created } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import { reportLimiter } from "@/lib/rate-limit";
import { parseBody, reportSchema } from "@/lib/validate";
import { fileReport } from "@/lib/reports";

/**
 * Reports the other side of a group-trip seat (threat model PL-4). The id is
 * the passenger's request: its passenger reports the trip's operator, and the
 * trip's operator reports that passenger. Which one the caller is, and whether
 * they are either, comes from the database.
 */
export const POST = withErrorHandler(async (req: NextRequest, ctx) => {
  const viewer = await requireViewer(req);
  reportLimiter.hit(viewer.userId);
  const { id } = await ctx.params;
  const body = await parseBody(req, reportSchema);
  return created(await fileReport(viewer, "TRIP_REQUEST", id, body));
});
