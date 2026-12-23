import { readSealed } from "@ride/db/errand-ops";
import { writeReport, type ReportRecord, type ReportRow } from "@ride/db/report-ops";
import {
  REPORT_WINDOW_DAYS,
  categoryAllowed,
  categoryAllowedAbout,
  withinReportWindow,
  type ReportCategoryName,
  type ReportSideName,
} from "@ride/db/reports";
import { prisma } from "@/lib/prisma";
import { auditRefusals } from "@/lib/actor";
import { ConcealedRecordError, ConflictError, NotFoundError, RateLimitError, ValidationError } from "@/lib/errors";
import { otherPerson, type JobKind, type PersonOnJob } from "@/lib/job-people";
import type { Viewer } from "@/lib/policy";

/**
 * Reports (threat model PL-4, ADR 0011): a participant on a trip reports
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
 *
 * Since ADR 0021 the same reports cover every job where people write to each other. Who the other
 * person is on those comes from `lib/job-people.ts`.
 */

/** A passenger's request in these states was on a booked trip, so its operator is known to them. */
export const REPORTABLE_REQUEST_STATUSES = ["BOOKED", "BOARDED", "COMPLETED", "NO_SHOW"] as const;

interface ReportTarget {
  reportedUserId: string;
  side: ReportSideName;
  tripRequestId: string | null;
  groupTripId: string | null;
  /** When the trip left: the report window counts from here. */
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
  const base = { tripRequestId: id, groupTripId: request.groupTripId };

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
    about: r.about,
    rideId: r.rideId,
    tripRequestId: r.tripRequestId,
    errandId: r.errandId,
    orderId: r.orderId,
    createdAt: r.createdAt,
    reviewedAt: r.resolvedAt,
  };
}

/** Files the report, or says why not. The note and any copied words are encrypted, and never audited. */
async function file(viewer: Viewer, row: ReportRow, now: Date) {
  const written = await writeReport(prisma, viewer, row, {}, now);
  if (written.ok) return written.report;
  throw written.reason === "DAILY_LIMIT" ? new RateLimitError(written.error) : new ConflictError(written.error);
}

function refuseUnlessReportable(viewer: Viewer, reportedUserId: string, at: Date, now: Date): void {
  if (reportedUserId === viewer.userId) throw new ConflictError("You cannot report yourself");
  if (!withinReportWindow(at, now)) {
    throw new ConflictError(`Anything older than ${REPORT_WINDOW_DAYS} days is reported to our team in Help, not here`);
  }
}

const wrongCategory = () => new ValidationError("That is not something you can report here", { category: ["Choose another category"] });

/**
 * Files one report about a ride or a group-trip seat. Refused, and audited as refused, when the
 * caller is not a participant, the trip is not one they can report yet or any more, or they
 * have reported it already. At most REPORTS_PER_DAY a day per account, counted in the database.
 */
export async function fileReport(
  viewer: Viewer,
  kind: "TRIP_REQUEST" | "RIDE",
  id: string,
  input: { category: ReportCategoryName; note: string },
  now: Date = new Date()
) {
  if (kind === "RIDE") return fileJobReport(viewer, "RIDE", id, input, now);
  const report = await auditRefusals(viewer, { action: "report.file", entityType: "TripRequest", entityId: id }, async () => {
    const target = await tripRequestTarget(viewer, id);
    refuseUnlessReportable(viewer, target.reportedUserId, target.at, now);
    if (!categoryAllowed(target.side, input.category)) throw wrongCategory();
    return file(viewer, { ...target, about: target.side === "PASSENGER" ? "DRIVER" : "CUSTOMER", ...input }, now);
  });
  return presentReport(report);
}

/**
 * Files one report about the other person on a ride, an order, a list or a pharmacy order
 * (ADR 0021). For "offensive or unwanted message" the server copies what that person wrote on the
 * job, so the reporter has nothing to retype and nothing to forge.
 *
 * A pharmacist's message is the customer's own health information (POPIA s26). Its words are
 * copied only when the customer ticked to send them (MS-1); otherwise the report says when it was
 * written and nothing more.
 */
export async function fileJobReport(
  viewer: Viewer,
  job: JobKind,
  id: string,
  input: { category: ReportCategoryName; note: string; about?: PersonOnJob; messageId?: string; shareMessage?: boolean },
  now: Date = new Date()
) {
  const entityType = { RIDE: "Ride", ORDER: "Order", ERRAND: "Errand" }[job];
  const report = await auditRefusals(viewer, { action: "report.file", entityType, entityId: id }, async () => {
    const other = await otherPerson(viewer, job, id, input.about);
    refuseUnlessReportable(viewer, other.userId, other.at, now);
    if (!categoryAllowedAbout(other.about, input.category)) throw wrongCategory();

    let content = input.category === "OFFENSIVE_MESSAGE" ? other.wrote : null;
    let contentAt: Date | null = null;
    if (input.messageId) {
      const message = other.about === "PHARMACY"
        ? await prisma.errandMessage.findFirst({
            where: { id: input.messageId, errandId: id, author: "PHARMACY" },
            select: { bodyEnc: true, createdAt: true },
          })
        : null;
      if (!message) throw new ValidationError("That message is not on this order", { messageId: ["Not found"] });
      contentAt = message.createdAt;
      content = input.shareMessage === true ? readSealed(message.bodyEnc) : null;
    }
    return file(
      viewer,
      {
        reportedUserId: other.userId,
        side: other.side,
        about: other.about,
        rideId: other.rideId,
        orderId: other.orderId,
        errandId: other.errandId,
        category: input.category,
        note: input.note,
        content,
        contentAt,
      },
      now
    );
  });
  return presentReport(report);
}
