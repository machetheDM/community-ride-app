import { Flag } from "lucide-react";
import { decryptField } from "@ride/db/crypto";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/session";
import { auditAdminRead } from "@/lib/audit";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { ActionForm } from "@/components/ActionForm";
import { resolveReport, setOperatorHold } from "@/lib/report-actions";

export const metadata = { title: "Reports" };
export const dynamic = "force-dynamic";

const CATEGORY_LABELS: Record<string, string> = {
  UNSAFE_DRIVING: "Unsafe driving",
  WRONG_VEHICLE: "Wrong vehicle or plate",
  HARASSMENT: "Harassment",
  THREAT_OR_VIOLENCE: "Threat or violence",
  PAYMENT_DISPUTE: "Payment dispute",
  NO_SHOW: "Operator did not come",
  OTHER: "Other",
};

const SAST = new Intl.DateTimeFormat("en-ZA", {
  timeZone: "Africa/Johannesburg",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

function readNote(noteEnc: string): string {
  try {
    return decryptField(noteEnc);
  } catch {
    return "(The note could not be decrypted: check FIELD_ENCRYPTION_KEY on the portal.)";
  }
}

/**
 * Reports between trip participants (threat model PL-4, ADR 0011): open ones
 * first, then the last 50 closed. ADMIN only, and every view is audited: the
 * notes are personal information, and an allegation of an offence is special
 * personal information under POPIA. Shown here are names and roles, the trip,
 * the category and the note; not phone numbers or addresses, which an admin
 * who needs to call someone looks up deliberately on the Users page.
 *
 * A report never pauses anyone by itself. Holding the operator is a decision
 * made here, and so is releasing them.
 */
export default async function ReportsPage() {
  const session = await requireAdmin();

  const select = {
    id: true,
    side: true,
    category: true,
    noteEnc: true,
    status: true,
    holdsOperator: true,
    resolutionNote: true,
    resolvedAt: true,
    createdAt: true,
    reporterUserId: true,
    reportedUserId: true,
    reporter: { select: { name: true, role: true } },
    reported: { select: { name: true, role: true } },
    ride: { select: { createdAt: true, status: true } },
    groupTrip: { select: { departAt: true, direction: true, event: { select: { title: true } } } },
  } as const;
  const open = await prisma.tripReport.findMany({ where: { status: "OPEN" }, select, orderBy: { createdAt: "asc" }, take: 100 });
  const closed = await prisma.tripReport.findMany({ where: { status: { not: "OPEN" } }, select, orderBy: { resolvedAt: "desc" }, take: 50 });
  const reports = [...open, ...closed];
  await auditAdminRead(session, "TripReport", reports.length);

  // How many open reports each reported person has: one report is a story, three is a pattern.
  const openAgainst = new Map<string, number>();
  for (const r of open) openAgainst.set(r.reportedUserId, (openAgainst.get(r.reportedUserId) ?? 0) + 1);
  const held = new Set(reports.filter((r) => r.holdsOperator).map((r) => r.reportedUserId)).size;

  return (
    <div className="p-8 space-y-6">
      <PageHeader
        title="Reports"
        subtitle={`${open.length} open · ${held} operator${held === 1 ? "" : "s"} held · filing a report never pauses anyone; a hold here does`}
      />

      {reports.length === 0 && <EmptyState title="No reports" description="Reports from passengers and operators appear here." />}

      {reports.map((r) => {
        const own = r.reporterUserId === session.userId || r.reportedUserId === session.userId;
        const operatorReported = r.reported.role === "DRIVER" || r.reported.role === "RIDER";
        const trip = r.groupTrip
          ? `${r.groupTrip.direction === "TO_EVENT" ? "To" : "Back from"} ${r.groupTrip.event.title}, ${SAST.format(r.groupTrip.departAt)}`
          : r.ride
            ? `Ride, ${SAST.format(r.ride.createdAt)} (${r.ride.status.toLowerCase()})`
            : "Trip";
        return (
          <Card key={r.id}>
            <div className="flex items-start justify-between gap-4 flex-wrap">
              <div>
                <p className="text-slate-100 font-semibold flex items-center gap-2">
                  <Flag size={14} className="text-amber-400" /> {CATEGORY_LABELS[r.category] ?? r.category}
                </p>
                <p className="text-slate-400 text-sm mt-1">{trip}</p>
                <p className="text-slate-500 text-xs mt-1">
                  {r.reporter.name} ({r.side === "PASSENGER" ? "passenger" : "operator"}) reported {r.reported.name} (
                  {r.reported.role.toLowerCase()}) · {SAST.format(r.createdAt)}
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {r.status === "OPEN" ? (
                  <Badge variant="warning">open</Badge>
                ) : (
                  <Badge variant={r.status === "UPHELD" ? "danger" : "neutral"}>{r.status === "UPHELD" ? "upheld" : "not upheld"}</Badge>
                )}
                {r.holdsOperator && <Badge variant="danger">operator held</Badge>}
                {(openAgainst.get(r.reportedUserId) ?? 0) > 1 && (
                  <Badge variant="info">{openAgainst.get(r.reportedUserId)} open about this person</Badge>
                )}
              </div>
            </div>

            <p className="text-slate-200 text-sm mt-4 whitespace-pre-wrap border-l-2 border-slate-700 pl-3">{readNote(r.noteEnc)}</p>

            {r.status !== "OPEN" && r.resolutionNote && (
              <p className="text-slate-400 text-xs mt-3">
                Resolved {r.resolvedAt ? SAST.format(r.resolvedAt) : ""}: {r.resolutionNote}
              </p>
            )}

            {own ? (
              <p className="text-slate-500 text-xs mt-4">You filed this report or it is about you: another admin must handle it.</p>
            ) : (
              <div className="mt-5 grid gap-6 lg:grid-cols-2">
                {r.status === "OPEN" && (
                  <ActionForm
                    action={resolveReport}
                    hidden={{ reportId: r.id }}
                    submitLabel="Resolve"
                    successMessage="Resolved."
                    fields={[
                      {
                        name: "outcome",
                        label: "Outcome",
                        type: "select",
                        required: true,
                        options: [
                          { value: "UPHELD", label: "Upheld" },
                          { value: "NOT_UPHELD", label: "Not upheld (releases any hold)" },
                        ],
                      },
                      { name: "note", label: "What was found and done", type: "textarea", required: true },
                    ]}
                  />
                )}
                {operatorReported && (r.holdsOperator || r.status === "OPEN") && (
                  <div>
                    <p className="text-slate-400 text-xs mb-2">
                      {r.holdsOperator
                        ? "The operator takes no new rides, deliveries or group trips while this hold stands."
                        : "Holding stops the operator taking new work until released. They are told only that a report is under review. On a ride, the reporter is the only passenger, so weigh their safety first."}
                    </p>
                    <ActionForm
                      action={setOperatorHold}
                      hidden={{ reportId: r.id, hold: r.holdsOperator ? "false" : "true" }}
                      submitLabel={r.holdsOperator ? "Release the hold" : "Hold the operator"}
                      successMessage="Saved."
                      fields={[]}
                    />
                  </div>
                )}
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
}
