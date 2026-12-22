import type { PushSender } from "./errand-alerts";
import type { Prisma } from "./generated/prisma/index";
import { tripAlert } from "./step-alerts";

/** Who has to hear that an event is off: read before the cancel, which ends the rows that say so. */
export interface EventGoers {
  title: string;
  passengers: string[];
  operators: string[];
}

export async function eventGoers(tx: Pick<Prisma.TransactionClient, "event" | "tripRequest" | "groupTrip" | "driver">, eventId: string): Promise<EventGoers> {
  // One query at a time: inside a transaction they share a connection (AGENTS.md, Conventions).
  const event = await tx.event.findUniqueOrThrow({ where: { id: eventId }, select: { title: true } });
  const requests = await tx.tripRequest.findMany({
    where: { eventId, status: { in: ["WAITING", "CONFIRMING", "BOOKED"] } },
    select: { customer: { select: { pushToken: true } } },
  });
  const trips = await tx.groupTrip.findMany({
    where: { eventId, status: { in: ["COUNTERED", "BOOKED"] } },
    select: { status: true, driverId: true, counterDriverId: true },
  });
  const driverIds = trips.flatMap((t) => (t.status === "BOOKED" ? t.driverId : t.counterDriverId) ?? []);
  const drivers = await tx.driver.findMany({ where: { id: { in: driverIds } }, select: { user: { select: { pushToken: true } } } });
  const tokens = (rows: (string | null)[]) => [...new Set(rows.filter((t): t is string => Boolean(t)))];
  return {
    title: event.title,
    passengers: tokens(requests.map((r) => r.customer.pushToken)),
    operators: tokens(drivers.map((d) => d.user.pushToken)),
  };
}

/** Sent after the commit. Never throws: the event is cancelled whether or not a push lands. */
export async function alertEventCancelled(push: PushSender, goers: EventGoers, onError: (message: string) => void = () => undefined): Promise<void> {
  try {
    const said = tripAlert.eventCancelled(goers.title);
    if (goers.passengers.length > 0) await push.toMany(goers.passengers, said.title, said.body, { screen: "my-trips" });
    if (goers.operators.length > 0) await push.toMany(goers.operators, said.title, said.body, { screen: "events" });
  } catch (error) {
    onError(error instanceof Error ? error.message : String(error));
  }
}
