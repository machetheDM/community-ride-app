import { recordAuditStrict, type Prisma } from "@ride/db";
import { encryptField } from "@ride/db/crypto";
import {
  REPORT_WINDOW_DAYS,
  REPORTS_PER_DAY,
  categoryAllowed,
  withinReportWindow,
  type ReportCategoryName,
  type ReportSideName,
} from "@ride/db/reports";
import { prisma } from "@/lib/prisma";
import { auditRefusals } from "@/lib/actor";
import { ConcealedRecordError, ConflictError, NotFoundError, RateLimitError, ValidationError } from "@/lib/errors";
import type { Viewer } from "@/lib/policy";

/**
 * Reports (threat model PL-4, ADR 0009): a participant on a trip reports
 * another. Who may report whom is read from the database on every call, never
 * from the body: the body carries a category and a note, nothing that names a
 * person. A passenger reports the operator of a trip they were booked on; an
 * operator reports a passenger booked on their trip; on a ride, the customer
 * and the driver report each other. Anyone else gets the same 404 as a missing
 * id, and the attempt is audited.
 *
 * Filing never pauses anyone. A report costs an account nothing to file, and
 * the adversary in PL-4 is exactly someone who books a seat to reach an
 * operator; an automatic pause would hand them a switch. An admin may hold the
 * operator from the portal.
 */

/** A passenger's request in these states was on a booked trip, so its operator is known to them. */
export const REPORTABLE_REQUEST_STATUSES = ["BOOKED", "BOARDED", "COMPLETED", "NO_SHOW"] as const;

interface ReportTarget {
  reportedUserId: string;
  side: ReportSideName;
  rideId: string | null;
  tripRequestId: string | null;
  groupTripId: string | null;
  /** When the trip left, or the ride was taken: the report window counts from here. */
  at: Date;
}

const reportable = (status: string) => (REPORTABLE_REQUEST_STATUSES as readonly string[]).includes(status);

/** The other party to a group-trip seat, as the caller stands to it. */
async function tripRequestTarget(viewer: Viewer, id: string): Promise<ReportTarget> {
  const request = await prisma.tripRequest.findUnique({
    where: { id },
    select: {
      customerId: true,
      status: true,
      groupTripId: true,
      groupTrip: { select: { departAt: true, driverId: true, driver: { select: { userId: true } } } },
    },
  });
  if (!request) throw new NotFoundError("Trip request");
  const trip = request.groupTrip;
  const base = { rideId: null, tripRequestId: id, groupTripId: request.groupTripId };

  if (request.customerId === viewer.userId) {
    if (!reportable(request.status) || !trip?.driver) throw new ConflictError("You can report the operator once your trip is booked");
    return { ...base, reportedUserId: trip.driver.userId, side: "PASSENGER", at: trip.departAt };
  }
  if (viewer.driverId && trip?.driverId === viewer.driverId) {
    if (!reportable(request.status)) throw new ConflictError("Only a passenger booked on your trip can be reported");
    return { ...base, reportedUserId: request.customerId, side: "OPERATOR", at: trip.departAt };
  }
  throw new ConcealedRecordError("Trip request");
}

/** The other party to a ride, as the caller stands to it. */
async function rideTarget(viewer: Viewer, id: string): Promise<ReportTarget> {
  const ride = await prisma.ride.findUnique({
    where: { id },
    select: { customerId: true, driverId: true, createdAt: true, acceptedAt: true, driver: { select: { userId: true } } },
  });
  if (!ride) throw new NotFoundError("Ride");
  const base = { rideId: id, tripRequestId: null, groupTripId: null, at: ride.acceptedAt ?? ride.createdAt };

  if (ride.customerId === viewer.userId) {
    if (!ride.driver) throw new ConflictError("You can report a driver once one has accepted your ride");
    return { ...base, reportedUserId: ride.driver.userId, side: "PASSENGER" };
  }
  if (viewer.driverId && ride.driverId === viewer.driverId) {
    return { ...base, reportedUserId: ride.customerId, side: "OPERATOR" };
  }
  throw new ConcealedRecordError("Ride");
}

export const reportSelect = {
  id: true,
  category: true,
  status: true,
  rideId: true,
  tripRequestId: true,
  createdAt: true,
  resolvedAt: true,
} satisfies Prisma.TripReportSelect;

type ReportRecord = Prisma.TripReportGetPayload<{ select: typeof reportSelect }>;

/**
 * A report as its reporter sees it: that it was received and whether it has
 * been reviewed. Not the outcome, not the admin's note, not whether the other
 * person was paused: that is the other person's information (POPIA), and an
 * outcome a reporter could read is one they could be pressed to show.
 */
export function presentReport(r: ReportRecord) {
  return {
    id: r.id,
    category: r.category,
    status: r.status === "OPEN" ? ("RECEIVED" as const) : ("REVIEWED" as const),
    rideId: r.rideId,
    tripRequestId: r.tripRequestId,
    createdAt: r.createdAt,
    reviewedAt: r.resolvedAt,
  };
}

/**
 * Files one report. Refused, and audited as refused, when the caller is not a
 * participant, the trip is not one they can report yet or any more, or they
 * have reported it already. At most REPORTS_PER_DAY a day per account, counted
 * in the database. The note is encrypted before it is written and never goes
 * into the audit log.
 */
export async function fileReport(
  viewer: Viewer,
  kind: "TRIP_REQUEST" | "RIDE",
  id: string,
  input: { category: ReportCategoryName; note: string },
  now: Date = new Date()
) {
  const attempt = { action: "report.file", entityType: kind === "RIDE" ? "Ride" : "TripRequest", entityId: id };
  const report = await auditRefusals(viewer, attempt, async () => {
    const target = kind === "RIDE" ? await rideTarget(viewer, id) : await tripRequestTarget(viewer, id);
    if (target.reportedUserId === viewer.userId) throw new ConflictError("You cannot report yourself");
    if (!withinReportWindow(target.at, now)) {
      throw new ConflictError(`Trips older than ${REPORT_WINDOW_DAYS} days are reported to support, not in the app`);
    }
    if (!categoryAllowed(target.side, input.category)) {
      throw new ValidationError("That is not something you can report here", { category: ["Choose another category"] });
    }

    const lastDay = await prisma.tripReport.count({
      where: { reporterUserId: viewer.userId, createdAt: { gte: new Date(now.getTime() - 86_400_000) } },
    });
    if (lastDay >= REPORTS_PER_DAY) {
      throw new RateLimitError("You have sent as many reports as one day allows. If you are in danger, call 10111 or 112.");
    }

    try {
      return await prisma.$transaction(async (tx) => {
        const created = await tx.tripReport.create({
          data: {
            reporterUserId: viewer.userId,
            reportedUserId: target.reportedUserId,
            side: target.side,
            rideId: target.rideId,
            tripRequestId: target.tripRequestId,
            groupTripId: target.groupTripId,
            category: input.category,
            noteEnc: encryptField(input.note),
          },
          select: reportSelect,
        });
        await recordAuditStrict(tx, {
          actorUserId: viewer.userId,
          actorRole: viewer.role,
          action: "report.file",
          entityType: "TripReport",
          entityId: created.id,
          detail: {
            side: target.side,
            category: input.category,
            reportedUserId: target.reportedUserId,
            rideId: target.rideId,
            tripRequestId: target.tripRequestId,
            groupTripId: target.groupTripId,
          },
        });
        return created;
      });
    } catch (error) {
      if ((error as { code?: string }).code === "P2002") {
        throw new ConflictError("You have already reported this trip. The team reviewing it will contact you if they need more.");
      }
      throw error;
    }
  });
  return presentReport(report);
}
