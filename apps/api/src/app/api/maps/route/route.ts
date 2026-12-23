import { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { parseBody, routeSchema } from "@/lib/validate";
import { ok } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import { getMapsConfig, maps, withMaps } from "@/lib/maps";
import { chargeMaps } from "@/lib/shared-limit";

/**
 * Full route between two points, including the encoded polyline the apps draw on
 * the map. Routes Pro (traffic-aware): 5,000 free calls a month, then $10 per 1,000.
 */
export const POST = withErrorHandler(async (req: NextRequest) => {
  const { userId } = requireAuth(req);
  await chargeMaps(userId);

  const { origin, destination } = await parseBody(req, routeSchema);
  const result = await withMaps(() => maps().getRoute(getMapsConfig(), origin, destination));

  return ok(result);
});
