import { ACTIVE_TRIP_STATUSES } from "@ride/db/lifecycle";
import type { ReportAboutName, ReportSideName } from "@ride/db/reports";
import { prisma } from "@/lib/prisma";
import { isActiveDelivery } from "@/lib/delivery";
import { ConcealedRecordError, ConflictError, NotFoundError, ValidationError } from "@/lib/errors";
import type { Viewer } from "@/lib/policy";

/**
 * Who the other person on a job is (ADR 0021, threat model MS-2). Reports and blocks both ask
 * here, so there is one answer: the caller names a job and "the rider" or "the pharmacy", and
 * the person is read from the database. A job the caller has no part in is a 404, like a
 * missing one.
 */

export type JobKind = "RIDE" | "ORDER" | "ERRAND";
export type PersonOnJob = "RIDER" | "STORE" | "PAYEE" | "CUSTOMER";

export interface OtherPerson {
  userId: string;
  about: ReportAboutName;
  /** The side the caller is on. */
  side: ReportSideName;
  /** When the job started: the report window counts from here. */
  at: Date;
  rideId: string | null;
  orderId: string | null;
  errandId: string | null;
  /** What this person wrote on the job that the caller could read, when it is not health data. */
  wrote: string | null;
  /** A pharmacy order: anything written on it is health data. */
  pharmacy: boolean;
  /** This person's part in the job has started and is not over: when a face may be shown (PP-1). */
  running: boolean;
}

const lines = (parts: (string | null | undefined)[]): string | null => {
  const text = parts.map((p) => p?.trim()).filter(Boolean).join("\n");
  return text || null;
};

export async function rideOther(viewer: Viewer, id: string): Promise<OtherPerson> {
  const ride = await prisma.ride.findUnique({
    where: { id },
    select: {
      status: true, customerId: true, driverId: true, createdAt: true, acceptedAt: true, pickupNote: true, cancelReason: true, cancelledBy: true,
      driver: { select: { userId: true } },
    },
  });
  if (!ride) throw new NotFoundError("Ride");
  const base = { rideId: id, orderId: null, errandId: null, at: ride.acceptedAt ?? ride.createdAt, pharmacy: false, running: ACTIVE_TRIP_STATUSES.includes(ride.status) };
  const reason = (by: string) => (ride.cancelledBy === by ? ride.cancelReason : null);
  if (ride.customerId === viewer.userId) {
    if (!ride.driver) throw new ConflictError("There is no driver on this ride yet");
    return { ...base, userId: ride.driver.userId, about: "DRIVER", side: "PASSENGER", wrote: lines([reason("DRIVER")]) };
  }
  if (viewer.driverId && ride.driverId === viewer.driverId) {
    return { ...base, userId: ride.customerId, about: "CUSTOMER", side: "OPERATOR", wrote: lines([ride.pickupNote, reason("CUSTOMER")]) };
  }
  throw new ConcealedRecordError("Ride");
}

const isDelivering = (delivery: { status: string } | null | undefined): boolean => Boolean(delivery && isActiveDelivery(delivery.status));

async function orderOther(viewer: Viewer, id: string, who: PersonOnJob): Promise<OtherPerson> {
  const order = await prisma.order.findUnique({
    where: { id },
    select: {
      customerId: true, errandId: true, createdAt: true, notes: true, cancelReason: true, cancelledBy: true,
      errand: { select: { addressNote: true } },
      store: { select: { merchant: { select: { userId: true } } } },
      delivery: { select: { status: true, riderId: true, failReason: true, rider: { select: { userId: true } } } },
    },
  });
  if (!order) throw new NotFoundError("Order");
  const { delivery } = order;
  const base = { rideId: null, orderId: id, errandId: null, at: order.createdAt, pharmacy: false, running: isDelivering(delivery) };
  if (order.customerId === viewer.userId) {
    if (order.errandId) throw new ConflictError("Open the list or the pharmacy order to do this");
    if (who === "STORE") {
      return { ...base, userId: order.store.merchant.userId, about: "STORE", side: "PASSENGER", wrote: lines([order.cancelledBy === "MERCHANT" ? order.cancelReason : null]) };
    }
    if (who !== "RIDER") throw new ValidationError("Choose the shop or the rider", { about: ["The shop or the rider"] });
    if (!delivery?.rider) throw new ConflictError("There is no rider on this order yet");
    return { ...base, userId: delivery.rider.userId, about: "RIDER", side: "PASSENGER", wrote: lines([delivery.failReason]) };
  }
  if (viewer.riderId && delivery?.riderId === viewer.riderId) {
    if (who !== "CUSTOMER") throw new ValidationError("Only the customer can be named here", { about: ["The customer"] });
    return { ...base, userId: order.customerId, about: "CUSTOMER", side: "OPERATOR", wrote: lines([order.notes, order.errand?.addressNote]) };
  }
  throw new ConcealedRecordError("Order");
}

/** From taking the list until it is delivered, cancelled or declined. */
const AGENT_AT_WORK: readonly string[] = ["ACCEPTED", "DEPOSIT_CONFIRMED", "PACKED"];

async function errandOther(viewer: Viewer, id: string, who: PersonOnJob): Promise<OtherPerson> {
  const errand = await prisma.errand.findUnique({
    where: { id },
    select: {
      kind: true, status: true, customerId: true, payeeUserId: true, createdAt: true,
      items: { orderBy: { position: "asc" }, select: { name: true, question: true, answer: true } },
      order: { select: { delivery: { select: { status: true, failReason: true, rider: { select: { userId: true } } } } } },
    },
  });
  if (!errand) throw new NotFoundError("Errand");
  const pharmacy = errand.kind === "PHARMACY";
  const base = { rideId: null, orderId: null, errandId: id, at: errand.createdAt, pharmacy, running: AGENT_AT_WORK.includes(errand.status) };
  if (errand.customerId === viewer.userId) {
    if (who === "RIDER") {
      const delivery = errand.order?.delivery;
      if (!delivery?.rider) throw new ConflictError("There is no rider on this order yet");
      return { ...base, userId: delivery.rider.userId, running: isDelivering(delivery), about: "RIDER", side: "PASSENGER", wrote: pharmacy ? null : lines([delivery.failReason]) };
    }
    if (who !== "PAYEE") throw new ValidationError("Choose who this is about", { about: ["The rider, or who took your order"] });
    if (!errand.payeeUserId) throw new ConflictError("Nobody has taken this list yet");
    return {
      ...base,
      userId: errand.payeeUserId,
      about: pharmacy ? "PHARMACY" : "AGENT",
      side: "PASSENGER",
      wrote: pharmacy ? null : lines(errand.items.map((i) => i.question)),
    };
  }
  // The pharmacy reports from the portal (`reportPharmacyCustomer`) and never blocks.
  if (!pharmacy && viewer.role === "ERRAND_AGENT" && errand.payeeUserId === viewer.userId) {
    if (who !== "CUSTOMER") throw new ValidationError("Only the customer can be named here", { about: ["The customer"] });
    return { ...base, userId: errand.customerId, about: "CUSTOMER", side: "OPERATOR", wrote: lines(errand.items.flatMap((i) => [i.name, i.answer])) };
  }
  throw new ConcealedRecordError("Errand");
}

export function otherPerson(viewer: Viewer, job: JobKind, id: string, who: PersonOnJob | undefined): Promise<OtherPerson> {
  if (job === "RIDE") return rideOther(viewer, id);
  if (!who) throw new ValidationError("Choose who this is about", { about: ["Required"] });
  return job === "ORDER" ? orderOther(viewer, id, who) : errandOther(viewer, id, who);
}
