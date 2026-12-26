import { NextRequest } from "next/server";
import { recordAuditStrict } from "@ride/db";
import { ACTIVE_TRIP_STATUSES, checkRideTransition, type RideStatus } from "@ride/db/lifecycle";
import { isBlockedPair } from "@ride/db/blocks";
import { isReviewPhone } from "@ride/db/review";
import { prisma } from "@/lib/prisma";
import { auditRefusals, requireViewer } from "@/lib/actor";
import { parseBody, rideTransitionSchema } from "@/lib/validate";
import { ok } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import {
  AuthorizationError,
  ConcealedRecordError,
  ConflictError,
  NotFoundError,
  ValidationError,
} from "@/lib/errors";
import { acceptRefusal, rideRelation, type RideRelation, type Viewer } from "@/lib/policy";
import { presentRide, rideSelect, type RideRecord } from "@/lib/views";
import { sendPushToUser } from "@/lib/notifications";
import { emitTripEvent } from "@/lib/analytics";
import { logger } from "@/lib/logger";
import { amountDue, loadPricingPolicy, passengersRefusal } from "@/lib/fare";
import { pauseRefusal } from "@/lib/group-trips";
import { mayContact } from "@/lib/blocks";
import { requireTerms } from "@/lib/start-job";
import { RIDE_LOST, rideAlert } from "@ride/db/step-alerts";
import { feeOn, seatsOf } from "@ride/db/trips";

/** Audit verb for each target status, used before the move is known to be valid. */
const VERB: Record<RideStatus, string> = {
  REQUESTED: "ride.status",
  ACCEPTED: "ride.accept",
  DRIVER_ARRIVED: "ride.arrive",
  IN_PROGRESS: "ride.start",
  COMPLETED: "ride.complete",
  CANCELLED: "ride.cancel",
};

/**
 * One ride, for its customer, its assigned driver or an admin.
 *
 * Used to answer anyone, with no token at all: the customer's phone, the
 * driver's full record and the last location (PLAN.md section 2, hole 2). Anyone
 * else now gets the same 404 as for an id that does not exist.
 */
export const GET = withErrorHandler(async (req: NextRequest, ctx) => {
  const viewer = await requireViewer(req);
  const { id } = await ctx.params;

  return auditRefusals(viewer, { action: "ride.read", entityType: "Ride", entityId: id }, async () => {
    const ride = await prisma.ride.findUnique({ where: { id }, select: rideSelect });
    if (!ride) throw new NotFoundError("Ride");
    const relation = rideRelation(viewer, ride);
    if (!relation) throw new ConcealedRecordError("Ride");
    // The one ride response with the number its call button dials (R11 interim), unless one of
    // the two has blocked the other (ADR 0021).
    const driver = ride.driverId ? await prisma.driver.findUnique({ where: { id: ride.driverId }, select: { userId: true } }) : null;
    return ok(presentRide(ride, relation, { dial: await mayContact(ride.customerId, driver?.userId) }));
  });
});

/**
 * Moves a ride one step through its lifecycle (`@ride/db/lifecycle`).
 *
 * This used to write whatever the body said: any signed-in user could set any
 * ride to any status and choose the final fare, and two drivers accepting the
 * same ride both "won", the second silently overwriting the first (PLAN.md hole
 * 4; threat model RD-3, RD-4, RD-5). Now:
 *
 * - the caller must be the ride's customer, its assigned driver, or an admin
 *   (or, to accept, an approved and online driver with an approved vehicle and
 *   no other active ride); anyone else gets 404;
 * - the move must be in the lifecycle table for that caller, or 409 / 403;
 * - the change is one conditional write on the status that was read (and, to
 *   accept, on there being no driver yet). If anything changed in between, the
 *   write matches no row and the answer is 409. That single statement is what
 *   makes two accepts of one ride produce one winner;
 * - the audit row commits in the same transaction as the change.
 */
export const PATCH = withErrorHandler(async (req: NextRequest, ctx) => {
  const viewer = await requireViewer(req);
  const { id } = await ctx.params;
  const body = await parseBody(req, rideTransitionSchema);

  const { ride, relation, previous } = await auditRefusals(
    viewer,
    { action: VERB[body.status], entityType: "Ride", entityId: id, detail: { to: body.status } },
    () => transition(viewer, id, body.status, body.cancelReason, body.groupDiscount === true)
  );

  await afterTransition(ride, relation, previous);
  return ok(presentRide(ride, relation));
});

async function transition(
  viewer: Viewer,
  id: string,
  to: RideStatus,
  cancelReason: string | undefined,
  groupDiscount: boolean
): Promise<{ ride: RideRecord; relation: RideRelation; previous: { status: RideStatus; driverId: string | null } }> {
  const current = await prisma.ride.findUnique({
    where: { id },
    select: {
      id: true,
      status: true,
      customerId: true,
      driverId: true,
      fareEstimate: true,
      passengers: true,
      groupDiscountPercent: true,
      customer: { select: { phone: true } },
    },
  });
  if (!current) throw new NotFoundError("Ride");

  const accepting = to === "ACCEPTED";
  // The group discount (R1) is the driver's to give, once, as they accept a ride
  // for two or more. Asked for anywhere else, it is a mistake to say so, not to ignore.
  if (groupDiscount && !accepting) {
    throw new ValidationError("The group discount is chosen when accepting a ride", {
      groupDiscount: ["Only when accepting"],
    });
  }
  if (groupDiscount && current.passengers < 2) {
    throw new ValidationError("The group discount is for a ride for two or more people", {
      groupDiscount: ["This ride is for one person"],
    });
  }
  let relation = rideRelation(viewer, current);

  // A driver accepting a waiting ride is not yet its driver. They are treated as
  // the prospective driver whether or not someone beat them to it, so that the
  // loser of a race hears 409 "taken" rather than a 404 that would make the app
  // think the ride vanished. This tells an eligible, approved driver that a ride
  // id exists, which the available list told them already.
  if (!relation && accepting && viewer.driverId) relation = "DRIVER";
  if (!relation) throw new ConcealedRecordError("Ride");

  const actor = relation;
  // Every DRIVER path above went through `viewer.driverId`; named here so the
  // conditional write below can never be built with an undefined filter, which
  // Prisma would silently drop.
  const driverId = viewer.driverId ?? null;
  if (actor === "DRIVER" && !driverId) throw new ConcealedRecordError("Ride");
  const now = new Date();
  // Our share of a completed ride, at the rate in force now, recorded as owed by
  // the driver who collected the fare (PLAN.md 3.8; AGENTS.md non-negotiable 3).
  const policy = to === "COMPLETED" || groupDiscount ? await loadPricingPolicy() : null;
  const feePercent = to === "COMPLETED" && policy ? policy.platformFeePercent : 0;
  // The size of the discount is the setting in force when the driver gives it,
  // kept on the ride so a later change to the setting does not reprice it.
  const discountPercent = groupDiscount && policy ? policy.groupDiscountPercent : 0;
  const due = amountDue(Number(current.fareEstimate), current.groupDiscountPercent, 0);

  const ride = await prisma.$transaction(async (tx) => {
    if (accepting && actor === "DRIVER" && driverId) {
      // Lock this driver's row so the same driver accepting two rides at once
      // is serialised: the second transaction waits here, then counts the first
      // one's ride as active and is refused. Without the lock both counts read
      // zero and the driver ends up holding two customers.
      await tx.$queryRaw`SELECT id FROM "ride"."Driver" WHERE id = ${driverId} FOR UPDATE`;
      const driver = await tx.driver.findUnique({
        where: { id: driverId },
        select: { isApproved: true, isOnline: true, vehicle: { select: { isApproved: true, type: true, seats: true } } },
      });
      const otherActiveRides = await tx.ride.count({
        where: { driverId, status: { in: [...ACTIVE_TRIP_STATUSES] }, id: { not: id } },
      });
      const refusal = driver
        ? acceptRefusal(driver, otherActiveRides, viewer, current)
        : "Not a registered driver";
      if (refusal) throw new AuthorizationError(refusal);
      // A ride for three cannot be accepted in a car with two seats (R1).
      const seats = driver?.vehicle ? seatsOf(driver.vehicle) : 0;
      const tooMany = current.passengers > 1 ? passengersRefusal(current.passengers, seats) : null;
      if (tooMany) throw new ConflictError(`This ride is for ${current.passengers} people. ${tooMany}`);
      const paused = await pauseRefusal(tx, viewer.userId);
      if (paused) throw new AuthorizationError(paused);
      await requireTerms(viewer.userId, tx);
      // A review account and a real person are never matched, whoever has the ride's id (RV-3).
      if (isReviewPhone(current.customer.phone) !== Boolean(viewer.review)) throw new ConflictError("This ride is no longer available");
      // The words of a lost race: a block is never told to the person blocked (MS-5).
      if (await isBlockedPair(tx, current.customerId, viewer.userId)) throw new ConflictError("This ride is no longer available");
    }

    const check = checkRideTransition(current.status, to, actor, { hasReason: Boolean(cancelReason) });
    if (!check.allowed) {
      if (check.refusal === "NO_SUCH_MOVE") {
        throw new ConflictError(
          accepting ? "This ride is no longer available" : `A ${current.status} ride cannot be moved to ${to}`
        );
      }
      if (check.refusal === "REASON_REQUIRED") {
        throw new ValidationError("A reason is required", { cancelReason: ["Say why you are cancelling"] });
      }
      throw new AuthorizationError("You cannot make this change to this ride");
    }

    const data = {
      status: to,
      ...(to === "ACCEPTED" ? { driverId, acceptedAt: now, groupDiscountPercent: discountPercent } : {}),
      ...(to === "DRIVER_ARRIVED" ? { arrivedAt: now } : {}),
      ...(to === "IN_PROGRESS" ? { startedAt: now } : {}),
      // The fare is the server's. A server recomputation from the driven route
      // is a later change; until then the booked estimate, less any group
      // discount the driver gave, is what is charged.
      ...(to === "COMPLETED" ? { completedAt: now, fareActual: due.payable.toFixed(2) } : {}),
      ...(to === "CANCELLED" ? { cancelledAt: now, cancelledBy: actor, cancelReason: cancelReason ?? null } : {}),
    };

    const written = await tx.ride.updateMany({
      where: {
        id,
        status: current.status,
        ...(accepting
          ? { driverId: null }
          : actor === "DRIVER"
            ? { driverId }
            : actor === "CUSTOMER"
              ? { customerId: viewer.userId }
              : {}),
      },
      data,
    });
    if (written.count !== 1) {
      throw new ConflictError(
        accepting ? "This ride is no longer available" : "This ride changed while you were updating it; reload it"
      );
    }

    if (to === "COMPLETED" && driverId) {
      await tx.driver.update({ where: { id: driverId }, data: { totalRides: { increment: 1 } } });
      // Our share of what was paid, after the discount (the owner's answer, R1).
      // A reviewer's ride earned nobody anything, so no fee is recorded for it (ADR 0022).
      const fee = viewer.review ? 0 : feeOn(due.payable, feePercent);
      if (fee > 0) {
        await tx.ledgerEntry.create({
          data: { operatorUserId: viewer.userId, kind: "FEE_DUE", amount: fee.toFixed(2), sourceType: "RIDE", sourceId: id },
        });
      }
    }

    await recordAuditStrict(tx, {
      actorUserId: viewer.userId,
      actorRole: viewer.role,
      action: check.action,
      entityType: "Ride",
      entityId: id,
      detail: {
        from: current.status,
        to,
        as: actor,
        ...(accepting && current.passengers > 1 ? { passengers: current.passengers, groupDiscountPercent: discountPercent } : {}),
        ...(cancelReason ? { reason: cancelReason } : {}),
      },
    });

    return tx.ride.findUniqueOrThrow({ where: { id }, select: rideSelect });
  });

  return { ride, relation: actor, previous: { status: current.status, driverId: current.driverId } };
}

/**
 * Notifications and analytics, after the change has committed.
 *
 * Neither may fail the request: the ride has already moved, and a 500 now would
 * tell the driver their tap did nothing when it did.
 */
async function afterTransition(
  ride: RideRecord,
  actor: RideRelation,
  previous: { status: RideStatus; driverId: string | null }
): Promise<void> {
  try {
    const finished = ride.status === "COMPLETED" || ride.status === "CANCELLED";
    if (finished && !isReviewPhone(ride.customer.phone)) emitTripEvent(ride);

    if (ride.status !== "REQUESTED" && actor !== "CUSTOMER") {
      const msg = rideAlert(ride.status, actor);
      const customer = await prisma.user.findUnique({ where: { id: ride.customerId }, select: { pushToken: true } });
      // A ride for two or more says what they will pay as soon as it is accepted,
      // discount included (R1): the owner asked that the requester see it then.
      const body =
        ride.status === "ACCEPTED" && ride.passengers > 1 ? `${msg.body} ${amountLine(ride)}` : msg.body;
      await sendPushToUser(customer?.pushToken, msg.title, body, { rideId: ride.id, screen: "ride" });
    }

    // A driver on the way to a pickup the customer has just cancelled needs to
    // know; before this they found out at the kerb.
    const driverId = previous.driverId;
    if (ride.status === "CANCELLED" && actor !== "DRIVER" && driverId && previous.status !== "REQUESTED") {
      const driver = await prisma.driver.findUnique({
        where: { id: driverId },
        select: { user: { select: { pushToken: true } } },
      });
      await sendPushToUser(driver?.user.pushToken, RIDE_LOST.title, RIDE_LOST.body, {
        rideId: ride.id,
        screen: "ride",
      });
    }
  } catch (error) {
    logger.warn("[rides] post-transition notification failed", {
      rideId: ride.id,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

/** "You pay R70.00 for 2 people (30% group discount)." */
function amountLine(ride: RideRecord): string {
  const due = amountDue(Number(ride.fareEstimate), ride.groupDiscountPercent, 0);
  const people = `for ${ride.passengers} people`;
  return due.discount > 0
    ? `You pay R${due.payable.toFixed(2)} ${people} (${due.discountPercent}% group discount).`
    : `You pay R${due.payable.toFixed(2)} ${people}.`;
}
