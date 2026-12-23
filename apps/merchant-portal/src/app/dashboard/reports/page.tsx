import { Flag } from "lucide-react";
import { decryptField } from "@ride/db/crypto";
import { depositReference } from "@ride/db/errands";
import { holdable, type ReportAboutName } from "@ride/db/reports";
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
  OFFENSIVE_MESSAGE: "Offensive or unwanted message",
  PAYMENT_DISPUTE: "Payment dispute",
  NO_SHOW: "Did not come",
  OTHER: "Other",
};

/** Who the report is about, on that job. Older rows have no `about`: the role says it. */
const ABOUT_LABELS: Record<ReportAboutName, string> = {
  CUSTOMER: "customer",
  DRIVER: "driver",
  RIDER: "delivery rider",
  AGENT: "Errand Agent",
  PHARMACY: "pharmacy",
  STORE: "shop",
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
 * Reports between the people on a job (threat model PL-4 and MS-1, ADR 0011 and 0021): open ones
 * first, then the last 50 closed. ADMIN only, and every view is audited: the
 * notes are personal information, and an allegation of an offence is special
 * personal information under POPIA. Shown here are names and roles, the trip,
 * the category and the note; not phone numbers or addresses, which an admin
 * who needs to call someone looks up deliberately on the Users page. What the reported person
 * wrote is shown when the report carries it; a pharmacist's message only when the customer chose
 * to send it, and otherwise the page says just when it was written.
 *
 * A report never pauses anyone by itself. Holding someone is a decision made here, and so is
 * releasing them.
 */
export default async function ReportsPage() {
  const session = await requireAdmin();

  const select = {
    id: true,
    side: true,
    about: true,
    category: true,
    noteEnc: true,
    contentEnc: true,
    contentAt: true,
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
    errand: { select: { id: true, kind: true, createdAt: true } },
    order: { select: { createdAt: true, store: { select: { name: true } } } },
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
    <div className="px-4 py-6 sm:px-6 lg:p-8 space-y-6">
      <PageHeader
        title="Reports"
        subtitle={`${open.length} open · ${held} ${held === 1 ? "person" : "people"} held · filing a report never pauses anyone; a hold here does`}
      />

      {reports.length === 0 && <EmptyState title="No reports" description="What customers, drivers, riders, Errand Agents and the pharmacist report about each other appears here." />}

      {reports.map((r) => {
        const own = r.reporterUserId === session.userId || r.reportedUserId === session.userId;
        const canHold = holdable(r.reported.role);
        const customerReported = r.reported.role === "CUSTOMER";
        const pharmacyMessage = r.about === "PHARMACY" && r.contentAt !== null;
        const trip = r.groupTrip
          ? `${r.groupTrip.direction === "TO_EVENT" ? "To" : "Back from"} ${r.groupTrip.event.title}, ${SAST.format(r.groupTrip.departAt)}`
          : r.ride
            ? `Ride, ${SAST.format(r.ride.createdAt)} (${r.ride.status.toLowerCase()})`
            : r.errand
              ? `${r.errand.kind === "PHARMACY" ? "Pharmacy order" : "Shopping list"} ${depositReference(r.errand.id)}, ${SAST.format(r.errand.createdAt)}`
              : r.order
                ? `Order from ${r.order.store.name}, ${SAST.format(r.order.createdAt)}`
                : "Trip";
        return (
          <Card key={r.id}>
            <div className="flex items-start justify-between gap-4 flex-wrap">
              <div>
                <p className="text-ink font-semibold flex items-center gap-2">
                  <Flag size={14} className="text-brand" /> {CATEGORY_LABELS[r.category] ?? r.category}
                </p>
                <p className="text-muted text-sm mt-1">{trip}</p>
                <p className="text-muted text-xs mt-1">
                  {r.reporter.name} ({r.side === "PASSENGER" ? "customer" : r.errand?.kind === "PHARMACY" ? "pharmacist" : "doing the job"}) reported {r.reported.name} (
                  {r.about ? ABOUT_LABELS[r.about] : r.reported.role.toLowerCase()}) · {SAST.format(r.createdAt)}
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {r.status === "OPEN" ? (
                  <Badge variant="warning">open</Badge>
                ) : (
                  <Badge variant={r.status === "UPHELD" ? "danger" : "neutral"}>{r.status === "UPHELD" ? "upheld" : "not upheld"}</Badge>
                )}
                {r.holdsOperator && <Badge variant="danger">on hold</Badge>}
                {(openAgainst.get(r.reportedUserId) ?? 0) > 1 && (
                  <Badge variant="info">{openAgainst.get(r.reportedUserId)} open about this person</Badge>
                )}
              </div>
            </div>

            <p className="text-ink text-sm mt-4 whitespace-pre-wrap border-l-2 border-line pl-3">
              {r.noteEnc ? readNote(r.noteEnc) : "The words are gone: this person deleted their account."}
            </p>

            {r.contentEnc ? (
              <div className="mt-4 rounded-2xl bg-canvas px-4 py-3">
                <p className="text-muted text-xs mb-1">
                  {pharmacyMessage
                    ? `The pharmacist's message of ${SAST.format(r.contentAt as Date)}. The customer chose to send it. It is health information: do not copy it anywhere.`
                    : `What ${r.reported.name.split(" ")[0]} wrote on this job`}
                </p>
                <p className="text-ink text-sm whitespace-pre-wrap break-words">{readNote(r.contentEnc)}</p>
              </div>
            ) : pharmacyMessage ? (
              <p className="text-muted text-xs mt-3">
                About the pharmacist&apos;s message of {SAST.format(r.contentAt as Date)}. The customer did not send its words. Ask them before you ask the pharmacy.
              </p>
            ) : null}

            {r.status !== "OPEN" && r.resolutionNote && (
              <p className="text-muted text-xs mt-3">
                Resolved {r.resolvedAt ? SAST.format(r.resolvedAt) : ""}: {r.resolutionNote}
              </p>
            )}

            {own ? (
              <p className="text-muted text-xs mt-4">You filed this report or it is about you: another admin must handle it.</p>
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
                {!canHold && r.status === "OPEN" && (
                  <p className="text-muted text-xs">
                    A shop or the pharmacy cannot be held here. Speak to its owner; an admin can hide a shop in Stores.
                  </p>
                )}
                {canHold && (r.holdsOperator || r.status === "OPEN") && (
                  <div>
                    <p className="text-muted text-xs mb-2">
                      {r.holdsOperator
                        ? customerReported
                          ? "They start no new ride, order, list or trip while this hold stands. What is under way goes on."
                          : "They take no new work while this hold stands. What is under way goes on."
                        : `${customerReported ? "Holding stops them starting anything new" : "Holding stops them taking new work"} until released. They are told only that a report is under review. They may guess who reported them, so weigh that person's safety first.`}
                    </p>
                    <ActionForm
                      action={setOperatorHold}
                      hidden={{ reportId: r.id, hold: r.holdsOperator ? "false" : "true" }}
                      submitLabel={r.holdsOperator ? "Release the hold" : "Hold this person"}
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
