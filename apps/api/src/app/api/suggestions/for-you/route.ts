import { NextRequest } from "next/server";
import { requireActiveUser } from "@/lib/auth";
import { ok } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import { forYou } from "@/lib/intelligence";

/**
 * "You might like" and "Ride to work", read from the customer's own history.
 * Both are rules, labelled in `basis`. Without marketing consent nothing is read
 * and both are null (POPIA s69; backlog R5).
 */
export const GET = withErrorHandler(async (req: NextRequest) => {
  const user = await requireActiveUser(req, "CUSTOMER");
  return ok(await forYou(user.userId));
});
