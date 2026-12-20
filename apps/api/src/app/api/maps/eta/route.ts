import { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { parseBody, routeSchema } from "@/lib/validate";
import { ok } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import { getMapsConfig, maps, withMaps } from "@/lib/maps";
import { chargeMaps } from "@/lib/shared-limit";

/**
 * Travel time and distance between two points, without the polyline.
 *
 * Separate from /route because the trip-preview screen re-runs this on every
 * vehicle-type change and does not need the geometry — and Google bills the two
 * endpoints independently.
 */
export const POST = withErrorHandler(async (req: NextRequest) => {
  const { userId } = requireAuth(req);
  await chargeMaps(userId);

  const { origin, destination } = await parseBody(req, routeSchema);
  const result = await withMaps(() => maps().getETA(getMapsConfig(), origin, destination));

  return ok(result);
});
