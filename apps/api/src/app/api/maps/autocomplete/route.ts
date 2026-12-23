import { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { parseBody, autocompleteSchema, placeResolveSchema } from "@/lib/validate";
import { ok } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import { getMapsConfig, maps, withMaps } from "@/lib/maps";
import { autocompleteLimiter } from "@/lib/rate-limit";

/**
 * Address autocomplete, and resolution of the chosen suggestion.
 *
 * Both halves share one `sessionToken`, which caps what one address costs: Google
 * bills the first 12 suggestion requests of a session and the final place lookup.
 * Without it every request is billed (docs/maps-platform-cost-estimate.md).
 *
 * POST = suggestions for partial input.
 * PUT  = resolve a chosen placeId to coordinates, closing the session.
 *
 * The limit here is looser than the other maps routes because typing legitimately
 * produces a burst of calls.
 */

export const POST = withErrorHandler(async (req: NextRequest) => {
  const { userId } = requireAuth(req);
  autocompleteLimiter.hit(userId);

  const { input, sessionToken, bias } = await parseBody(req, autocompleteSchema);

  const suggestions = await withMaps(() =>
    maps().placesAutocomplete(getMapsConfig(), input, { sessionToken, bias })
  );

  return ok(suggestions);
});

export const PUT = withErrorHandler(async (req: NextRequest) => {
  const { userId } = requireAuth(req);
  autocompleteLimiter.hit(userId);

  const { placeId, sessionToken } = await parseBody(req, placeResolveSchema);

  const address = await withMaps(() =>
    maps().getPlaceCoordinates(getMapsConfig(), placeId, sessionToken)
  );

  return ok(address);
});
