"use server";

import { revalidatePath } from "next/cache";
import { recordAuditStrict } from "@ride/db";
import { holdable } from "@ride/db/reports";
import { prisma } from "./prisma";
import { sessionFor } from "./session";
import { requestIp } from "./audit";
import type { FormState } from "./event-actions";
import { parseHoldForm, parseResolveForm } from "./report-forms";

/**
 * The admin's actions on reports (threat model PL-4, ADR 0011). Each re-checks
 * the admin session, refuses an admin acting on a report they filed or one
 * about themselves (nothing approves itself), writes conditionally on the
 * state it read, and records the audit row in the same transaction.
 */

async function loadForAdmin(reportId: string, adminUserId: string) {
  const report = await prisma.tripReport.findUnique({
    where: { id: reportId },
    select: { reporterUserId: true, reportedUserId: true, status: true, reported: { select: { role: true } } },
  });
  if (!report) return { error: "That report no longer exists" } as const;
  if (report.reporterUserId === adminUserId || report.reportedUserId === adminUserId) {
    return { error: "Another admin must handle a report you filed or one about you" } as const;
  }
  return { report } as const;
}

/**
 * Closes an OPEN report as upheld or not, with the reason. Not upheld also
 * releases any hold it placed, in the same write: an operator cleared of a
 * report must not stay paused by it. Upheld leaves the hold as the admin set it.
 */
export async function resolveReport(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await sessionFor("admin");
  if (!session) return { error: "Not authenticated" };
  const parsed = parseResolveForm(Object.fromEntries(formData));
  if (!parsed.ok) return { errors: parsed.errors };
  const { reportId, outcome, note } = parsed.value;

  const loaded = await loadForAdmin(reportId, session.userId);
  if ("error" in loaded) return { error: loaded.error };

  const ip = await requestIp();
  const done = await prisma.$transaction(async (tx) => {
    const written = await tx.tripReport.updateMany({
      where: { id: reportId, status: "OPEN" },
      data: {
        status: outcome,
        resolutionNote: note,
        resolvedById: session.userId,
        resolvedAt: new Date(),
        ...(outcome === "NOT_UPHELD" ? { holdsOperator: false } : {}),
      },
    });
    if (written.count !== 1) return false;
    await recordAuditStrict(tx, {
      actorUserId: session.userId,
      actorRole: session.role,
      action: "report.resolve",
      entityType: "TripReport",
      entityId: reportId,
      ip,
      detail: { channel: "portal", outcome, reportedUserId: loaded.report.reportedUserId },
    });
    return true;
  });
  if (!done) return { error: "Someone has already resolved this report" };
  revalidatePath("/dashboard/reports");
  return { ok: true, id: reportId };
}

/**
 * Holds the reported person or releases the hold. A driver, rider or Errand Agent takes no new work
 * (`pauseRefusal` in the API); a customer starts nothing new (`requireMayStart`, ADR 0021). Only
 * over an OPEN report; a hold can be released at any time.
 */
export async function setOperatorHold(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await sessionFor("admin");
  if (!session) return { error: "Not authenticated" };
  const parsed = parseHoldForm(Object.fromEntries(formData));
  if (!parsed.ok) return { errors: parsed.errors };
  const { reportId, hold } = parsed.value;

  const loaded = await loadForAdmin(reportId, session.userId);
  if ("error" in loaded) return { error: loaded.error };
  const role = loaded.report.reported.role;
  if (hold && !holdable(role)) return { error: "A shop, the pharmacy or an admin cannot be held here" };

  const ip = await requestIp();
  const done = await prisma.$transaction(async (tx) => {
    const written = await tx.tripReport.updateMany({
      where: { id: reportId, holdsOperator: !hold, ...(hold ? { status: "OPEN" as const } : {}) },
      data: hold ? { holdsOperator: true, heldById: session.userId, heldAt: new Date() } : { holdsOperator: false },
    });
    if (written.count !== 1) return false;
    await recordAuditStrict(tx, {
      actorUserId: session.userId,
      actorRole: session.role,
      action: hold ? "report.hold" : "report.release",
      entityType: "TripReport",
      entityId: reportId,
      ip,
      detail: { channel: "portal", reportedUserId: loaded.report.reportedUserId },
    });
    return true;
  });
  if (!done) return { error: hold ? "This report is closed or already holds them" : "This report holds no one" };
  revalidatePath("/dashboard/reports");
  return { ok: true, id: reportId };
}
