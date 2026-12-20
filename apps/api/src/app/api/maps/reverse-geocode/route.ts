import { NextRequest } from "next/server";
import { requireActiveUser } from "@/lib/auth";
import { parseBody, reverseGeocodeSchema } from "@/lib/validate";
import { ok } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import { getMapsConfig, namePoint, withMaps } from "@/lib/maps";
import { chargeMaps } from "@/lib/shared-limit";

/**
 * The phone's position → the nearest named place, for "Use my current location"
 * on the pickup (R2, docs/backlog/2026-12-17-owner-requests.md).
 *
 * A point with no name nearby is answered, not refused: `named: false` and the
 * point written out, so the customer can add a note ("blue gate next to the
 * spaza") and book from the point itself. Some streets have no name, which is
 * why the owner asked for this.
 *
 * A billed Geocoding call, so it counts against the same limit per account as
 * every other Maps call (`chargeMaps`, threat model RD-13), before anything is
 * looked up. Without a Maps key it answers 503 like the other Maps routes; in
 * development the stand-in answers it (lib/maps-standin.ts).
 */
export const POST = withErrorHandler(async (req: NextRequest) => {
  const { userId } = await requireActiveUser(req);
  await chargeMaps(userId);

  const point = await parseBody(req, reverseGeocodeSchema);
  // Fails fast with 503 when Maps is not configured, before any lookup.
  await withMaps(async () => getMapsConfig());

  return ok(await namePoint(point));
});
