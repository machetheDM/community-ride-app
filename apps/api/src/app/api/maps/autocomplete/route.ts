import { NextRequest } from "next/server";
import { requireAuth } from "@/lib/auth";
import { parseBody, autocompleteSchema, placeResolveSchema } from "@/lib/validate";
import { ok } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import { getMapsConfig, maps, withMaps } from "@/lib/maps";
import { chargePlace, chargeSuggestion } from "@/lib/shared-limit";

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
 * The limit a minute is looser than the other maps routes because typing legitimately
 * produces a burst of calls. Each half also has its own count a day for the account,
 * because the project's daily limit is shared by everyone (threat model RD-13).
 */

export const POST = withErrorHandler(async (req: NextRequest) => {
  const { userId } = requireAuth(req);
  await chargeSuggestion(userId);

  const { input, sessionToken, bias } = await parseBody(req, autocompleteSchema);

  const suggestions = await withMaps(() =>
    maps().placesAutocomplete(getMapsConfig(), input, { sessionToken, bias })
  );

  return ok(suggestions);
});

export const PUT = withErrorHandler(async (req: NextRequest) => {
  const { userId } = requireAuth(req);
  await chargePlace(userId);

  const { placeId, sessionToken } = await parseBody(req, placeResolveSchema);

  const address = await withMaps(() =>
    maps().getPlaceCoordinates(getMapsConfig(), placeId, sessionToken)
  );

  return ok(address);
});
