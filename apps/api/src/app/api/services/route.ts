import { servicesOn } from "@ride/db/services";
import { prisma } from "@/lib/prisma";
import { ok } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";

export const dynamic = "force-dynamic";

/** What the apps show. Public: the welcome screen says what is on offer before anyone signs in. */
export const GET = withErrorHandler(async () => {
  const on = await servicesOn(prisma);
  return ok({ rides: on.RIDES, eventTrips: on.EVENT_TRIPS });
});
