import { recordAuditStrict } from "./audit";
import { encryptField } from "./crypto";
import type { Prisma, PrismaClient } from "./generated/prisma/index";
import {
  REPORT_NOTE_MAX,
  REPORT_NOTE_MIN,
  REPORT_WINDOW_DAYS,
  REPORTS_PER_DAY,
  categoryAllowedAbout,
  withinReportWindow,
  type ReportAboutName,
  type ReportCategoryName,
  type ReportSideName,
} from "./reports";

/**
 * Writing a report (threat model PL-4 and MS-1, ADR 0011 and 0021), shared by the API and the
 * pharmacist's desk in the portal. Who may report whom is decided by the caller, from the
 * database; this holds the daily limit, the one-report rule, the encryption and the audit row.
 * The audit row carries ids and the reason, never a word anybody wrote.
 */

type Db = Pick<PrismaClient, "$transaction" | "tripReport" | "errand">;

export interface ReportRow {
  reportedUserId: string;
  side: ReportSideName;
  about: ReportAboutName;
  rideId?: string | null;
  tripRequestId?: string | null;
  groupTripId?: string | null;
  errandId?: string | null;
  orderId?: string | null;
  category: ReportCategoryName;
  note: string;
  /** What the reported person wrote, when it may be sent. Encrypted here. */
  content?: string | null;
  contentAt?: Date | null;
}

export const reportSelect = {
  id: true,
  about: true,
  category: true,
  status: true,
  rideId: true,
  tripRequestId: true,
  errandId: true,
  orderId: true,
  createdAt: true,
  resolvedAt: true,
} satisfies Prisma.TripReportSelect;
export type ReportRecord = Prisma.TripReportGetPayload<{ select: typeof reportSelect }>;

export type WriteReport =
  | { ok: true; report: ReportRecord }
  | { ok: false; reason: "DAILY_LIMIT" | "ALREADY"; error: string };

export async function writeReport(
  db: Db,
  reporter: { userId: string; role: string },
  row: ReportRow,
  from: { ip?: string; channel?: string } = {},
  now: Date = new Date()
): Promise<WriteReport> {
  const lastDay = await db.tripReport.count({
    where: { reporterUserId: reporter.userId, createdAt: { gte: new Date(now.getTime() - 86_400_000) } },
  });
  if (lastDay >= REPORTS_PER_DAY) {
    return { ok: false, reason: "DAILY_LIMIT", error: "You have sent as many reports as one day allows. If you are in danger, call 10111 or 112." };
  }
  const job = {
    rideId: row.rideId ?? null,
    tripRequestId: row.tripRequestId ?? null,
    groupTripId: row.groupTripId ?? null,
    errandId: row.errandId ?? null,
    orderId: row.orderId ?? null,
  };
  try {
    const report = await db.$transaction(async (tx) => {
      const created = await tx.tripReport.create({
        data: {
          ...job,
          reporterUserId: reporter.userId,
          reportedUserId: row.reportedUserId,
          side: row.side,
          about: row.about,
          category: row.category,
          noteEnc: encryptField(row.note),
          contentEnc: row.content ? encryptField(row.content) : null,
          contentAt: row.contentAt ?? null,
        },
        select: reportSelect,
      });
      await recordAuditStrict(tx, {
        actorUserId: reporter.userId,
        actorRole: reporter.role,
        action: "report.file",
        entityType: "TripReport",
        entityId: created.id,
        ...(from.ip ? { ip: from.ip } : {}),
        detail: {
          ...(from.channel ? { channel: from.channel } : {}),
          side: row.side,
          about: row.about,
          category: row.category,
          reportedUserId: row.reportedUserId,
          ...job,
          contentSent: Boolean(row.content),
        },
      });
      return created;
    });
    return { ok: true, report };
  } catch (error) {
    if ((error as { code?: string }).code === "P2002") {
      return { ok: false, reason: "ALREADY", error: "You have already reported this. The team reviewing it will contact you if they need more." };
    }
    throw error;
  }
}

/**
 * The pharmacist reports the customer of an order they hold. Never the customer's words: a
 * message about medicine is the customer's to share, not the pharmacy's (MS-1). Filing changes
 * nothing about the order, and blocks nobody: this may be the only pharmacy (ADR 0021).
 */
export async function reportPharmacyCustomer(
  db: Db,
  actor: { userId: string; role: string },
  errandId: string,
  input: { category: string; note: string },
  from: { ip?: string } = {}
): Promise<{ ok: true } | { ok: false; error: string }> {
  const errand = await db.errand.findFirst({
    where: { id: errandId, kind: "PHARMACY", payeeUserId: actor.userId },
    select: { customerId: true, createdAt: true },
  });
  if (!errand) return { ok: false, error: "No such order" };
  const { category } = input;
  if (!categoryAllowedAbout("CUSTOMER", category)) return { ok: false, error: "Choose what happened" };
  const note = input.note.trim();
  if (note.length < REPORT_NOTE_MIN || note.length > REPORT_NOTE_MAX) {
    return { ok: false, error: `Say what happened, in ${REPORT_NOTE_MIN} to ${REPORT_NOTE_MAX} characters` };
  }
  if (!withinReportWindow(errand.createdAt)) return { ok: false, error: `Orders older than ${REPORT_WINDOW_DAYS} days are reported to our team in Help` };
  const written = await writeReport(
    db,
    actor,
    { reportedUserId: errand.customerId, side: "OPERATOR", about: "CUSTOMER", errandId, category, note },
    { ...from, channel: "portal" }
  );
  return written.ok ? { ok: true } : { ok: false, error: written.error };
}
