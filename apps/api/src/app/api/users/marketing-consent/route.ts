import { NextRequest } from "next/server";
import { requireActiveUser } from "@/lib/auth";
import { getClientIp } from "@/lib/client-ip";
import { parseBody } from "@/lib/validate";
import { ok } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import { consentSchema, readMarketingConsent, setMarketingConsent } from "@/lib/intelligence";

/**
 * The customer's marketing consent (POPIA s69; backlog R5, threat model MK-1).
 *
 * Off until the customer turns it on. It covers "did you forget to order?"
 * reminders, "You might like" and "Ride to work", and nothing about a trip or an
 * order the customer asked for: those messages need no marketing consent and are
 * not affected by it. Each change is an audit row, the record of consent.
 */
export const GET = withErrorHandler(async (req: NextRequest) => {
  const user = await requireActiveUser(req, "CUSTOMER");
  return ok(await readMarketingConsent(user.userId));
});

export const PUT = withErrorHandler(async (req: NextRequest) => {
  const user = await requireActiveUser(req, "CUSTOMER");
  const { marketingConsent } = await parseBody(req, consentSchema);
  return ok(await setMarketingConsent(user.userId, marketingConsent, getClientIp(req)));
});
