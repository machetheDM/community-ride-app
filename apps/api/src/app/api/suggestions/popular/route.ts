import { NextRequest } from "next/server";
import { requireActiveUser } from "@/lib/auth";
import { parseQuery } from "@/lib/validate";
import { ok } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import { popularNear, popularQuerySchema } from "@/lib/intelligence";

/**
 * "Popular now": orders in the last hour and day per item and store near the
 * customer. A count, labelled as one in `basis`, not a model. A count under three
 * is never shown, so it cannot point at one person's order (backlog R5).
 *
 * Signed in, so the counts are not an open feed of a store's trade.
 */
export const GET = withErrorHandler(async (req: NextRequest) => {
  const user = await requireActiveUser(req, "CUSTOMER");
  const { lat, lng } = parseQuery(req, popularQuerySchema);
  return ok(await popularNear(user.userId, lat, lng));
});
