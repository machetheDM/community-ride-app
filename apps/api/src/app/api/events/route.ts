import { servicesOn } from "@ride/db/services";
import { prisma } from "@/lib/prisma";
import { ok } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import { presentPublicEvent, publicEventSelect } from "@/lib/events";

/**
 * Upcoming published events, soonest first. Public: the customer app shows them
 * before sign-in, as the event page does. None while event trips are off (ADR 0024).
 */
export const GET = withErrorHandler(async () => {
  if (!(await servicesOn(prisma)).EVENT_TRIPS) return ok([]);
  const events = await prisma.event.findMany({
    where: { status: "PUBLISHED", startsAt: { gt: new Date() } },
    select: publicEventSelect,
    orderBy: { startsAt: "asc" },
    take: 50,
  });
  return ok(events.map(presentPublicEvent));
});
