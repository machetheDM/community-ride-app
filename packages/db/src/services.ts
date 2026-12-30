import type { Prisma } from "./generated/prisma/index";
import { recordAuditStrict } from "./audit";

/**
 * What customers can ask for besides deliveries, each behind a switch (ADR 0024). A switch that is
 * missing or unreadable is off. It stops new requests only: a trip already asked for runs to its end.
 */
export const SERVICES = ["RIDES", "EVENT_TRIPS"] as const;
export type Service = (typeof SERVICES)[number];

export const isService = (v: unknown): v is Service => (SERVICES as readonly unknown[]).includes(v);

/** Shown to the person as it is. */
export const SERVICE_CLOSED: Record<Service, string> = {
  RIDES: "Rides are not open yet. You can order from the stores now.",
  EVENT_TRIPS: "Event trips are not open yet. You can order from the stores now.",
};

export type ServicesOn = Record<Service, boolean>;

export async function servicesOn(db: Pick<Prisma.TransactionClient, "serviceSwitch">): Promise<ServicesOn> {
  const rows = await db.serviceSwitch.findMany({ select: { service: true, isOn: true } });
  const on = new Set(rows.filter((r) => r.isOn).map((r) => r.service));
  return { RIDES: on.has("RIDES"), EVENT_TRIPS: on.has("EVENT_TRIPS") };
}

/** Turns one on or off, with who did it. False when it was that way already. */
export async function setService(
  tx: Prisma.TransactionClient,
  service: Service,
  isOn: boolean,
  actor: { userId: string; role: string; ip?: string }
): Promise<boolean> {
  const { count } = await tx.serviceSwitch.updateMany({
    where: { service, isOn: !isOn },
    data: { isOn, updatedById: actor.userId, updatedAt: new Date() },
  });
  if (count === 0) return false;
  await recordAuditStrict(tx, {
    actorUserId: actor.userId, actorRole: actor.role, ip: actor.ip,
    action: "service.switch", entityType: "ServiceSwitch", entityId: service, detail: { isOn },
  });
  return true;
}
