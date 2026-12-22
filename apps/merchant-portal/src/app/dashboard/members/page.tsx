import { randomUUID } from "node:crypto";
import { IdCard, UserPlus, Hourglass } from "lucide-react";
import { OWED_LIMIT_RANDS, owedBalance } from "@ride/db/trips";
import { adminFeeOutstanding, joiningFeeOutstanding, termsForNewMember } from "@ride/db/membership";
import { DOCUMENT_KINDS, VEHICLE_TYPES } from "@ride/db/members";
import { prisma } from "@/lib/prisma";
import { requireCapability } from "@/lib/session";
import { auditAdminRead } from "@/lib/audit";
import { currentOffer, rands, saDate } from "@/lib/offer";
import { DOCUMENT_LABELS } from "@/lib/member-forms";
import { approveMemberAction, recordMemberPaymentAction, registerMemberAction } from "@/lib/member-actions";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { FigureChip } from "@/components/ui/FigureChip";
import { ActionForm, type FieldSpec } from "@/components/ActionForm";
import { OfferPrice } from "@/components/OfferPrice";

export const metadata = { title: "Members" };
export const dynamic = "force-dynamic";

const VEHICLE_LABELS: Record<string, string> = {
  SEDAN: "Sedan",
  MINIVAN: "Minivan",
  BAKKIE: "Bakkie",
  MINIBUS: "Minibus (15 seats)",
  SCOOTER: "Scooter",
  BICYCLE: "Bicycle",
};

const REGISTER_FIELDS: FieldSpec[] = [
  {
    name: "kind",
    label: "Member",
    type: "select",
    required: true,
    options: [
      { value: "DRIVER", label: "Driver or minibus operator" },
      { value: "RIDER", label: "Scooter rider" },
      { value: "ERRAND_AGENT", label: "Errand Agent (no vehicle)" },
    ],
  },
  { name: "name", label: "Name", required: true, placeholder: "As customers will see it" },
  { name: "phone", label: "Mobile number", type: "tel", required: true, placeholder: "082 123 4567", hint: "They sign in to the driver app with this number." },
  { name: "idNumber", label: "ID number", placeholder: "13 digits", hint: "Stored encrypted; only the last four are ever shown." },
  { name: "licenseNumber", label: "Driving licence number", hint: "Drivers only. Riders may leave it empty." },
  {
    name: "vehicleType",
    label: "Vehicle",
    type: "select",
    options: VEHICLE_TYPES.map((t) => ({ value: t, label: VEHICLE_LABELS[t] })),
  },
  { name: "make", label: "Make (not for an Errand Agent)", placeholder: "Toyota" },
  { name: "model", label: "Model", placeholder: "Quantum" },
  { name: "year", label: "Year", type: "number", placeholder: "2019" },
  { name: "color", label: "Colour", placeholder: "White" },
  { name: "licensePlate", label: "Number plate", placeholder: "ND 123-456" },
  { name: "seats", label: "Passenger seats", type: "number", hint: "Leave empty for the vehicle type's usual count." },
  ...DOCUMENT_KINDS.flatMap((kind): FieldSpec[] => [
    { name: `doc_${kind}`, label: `${DOCUMENT_LABELS[kind]} number`, hint: "Drivers. Only from the original document in your hand." },
    { name: `exp_${kind}`, label: `${DOCUMENT_LABELS[kind]} expires`, type: "date" },
  ]),
];

/**
 * Members (backlog R6): the owner registers a driver or scooter rider, records
 * their documents from the originals, approves them (which writes their terms
 * and raises the joining fee), and records what they pay. What anyone owes is
 * derived from the ledger on every load. ADMIN only, and the view is audited.
 */
export default async function MembersPage() {
  const session = await requireCapability("members.register");
  const now = new Date();
  const offer = await currentOffer(now);

  const users = await prisma.user.findMany({
    where: { role: { in: ["DRIVER", "RIDER", "ERRAND_AGENT"] } },
    orderBy: { createdAt: "desc" },
    take: 300,
    select: {
      id: true,
      name: true,
      role: true,
      createdAt: true,
      driverProfile: { select: { isApproved: true, isOnline: true, idNumberLast4: true, vehicle: { select: { type: true, make: true, model: true, licensePlate: true } } } },
      riderProfile: { select: { isApproved: true, isOnline: true, idNumberLast4: true, vehicle: { select: { type: true, make: true, model: true, licensePlate: true } } } },
      operatorDocuments: { select: { kind: true, status: true } },
      ledgerEntries: { select: { kind: true, amount: true } },
      membership: {
        select: {
          joinedAt: true,
          grandfathered: true,
          joiningFee: true,
          normalJoiningFee: true,
          freeAdminMonths: true,
          adminFeeFromMonth: true,
          promotion: { select: { name: true } },
        },
      },
    },
  });
  await auditAdminRead(session, "Member", users.length);

  const rows = users.map((u) => {
    const profile = u.role === "DRIVER" ? u.driverProfile : u.riderProfile;
    return {
      ...u,
      profile,
      approved: profile?.isApproved ?? false,
      joiningOwed: joiningFeeOutstanding(u.ledgerEntries),
      adminOwed: adminFeeOutstanding(u.ledgerEntries),
      owed: owedBalance(u.ledgerEntries),
    };
  });
  const waiting = rows.filter((r) => !r.approved);
  const approved = rows.filter((r) => r.approved);
  const preview = offer.schedule ? termsForNewMember(offer.schedule, offer.promotion, now) : null;
  const joiningOutstanding = rows.reduce((s, r) => s + Math.max(0, r.joiningOwed), 0);

  return (
    <div className="px-4 py-6 sm:px-6 lg:p-8 space-y-8 page-enter">
      <PageHeader title="Members" subtitle="Drivers, minibus operators and scooter riders: register, approve, and record their fees." />

      <div className="flex flex-wrap gap-3">
        <FigureChip icon={IdCard} label="Approved" value={String(approved.length)} />
        <FigureChip icon={Hourglass} label="Waiting" value={String(waiting.length)} />
        <FigureChip icon={UserPlus} label="Joining fees owed" value={rands(joiningOutstanding)} />
      </div>

      <section aria-labelledby="offer-heading" className="space-y-3">
        <h2 id="offer-heading" className="text-sm font-semibold text-ink">What a member joining today pays</h2>
        <OfferPrice offer={offer} />
      </section>

      <Card>
        <h2 className="text-base font-semibold text-ink mb-1 flex items-center gap-2">
          <UserPlus size={18} aria-hidden /> Register a member
        </h2>
        <p className="text-sm text-muted mb-5">
          They start unapproved. Approving them raises their joining fee; they can go online once it is paid. Members can also send their
          documents from the driver app.
        </p>
        <ActionForm action={registerMemberAction} fields={REGISTER_FIELDS} submitLabel="Register" successMessage="Registered. Approve them below." />
      </Card>

      <section className="space-y-4" aria-labelledby="waiting-heading">
        <h2 id="waiting-heading" className="text-base font-semibold text-ink">Waiting for approval</h2>
        {waiting.length === 0 ? (
          <Card>
            <EmptyState title="Nobody is waiting" description="Members you register, or who sign up, appear here until you approve them." />
          </Card>
        ) : (
          waiting.map((m) => (
            <Card key={m.id}>
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div>
                  <p className="text-ink font-semibold">{m.name}</p>
                  <p className="text-muted text-xs">
                    {m.role === "DRIVER" ? "Driver" : m.role === "ERRAND_AGENT" ? "Errand Agent" : "Scooter rider"} · registered {saDate(m.createdAt)}
                    {m.profile?.idNumberLast4 ? ` · ID ••• ${m.profile.idNumberLast4}` : ""}
                  </p>
                  <p className="text-sm text-ink-2 mt-2">
                    {m.profile?.vehicle
                      ? `${VEHICLE_LABELS[m.profile.vehicle.type] ?? m.profile.vehicle.type}: ${m.profile.vehicle.make} ${m.profile.vehicle.model}, ${m.profile.vehicle.licensePlate}`
                      : "No vehicle yet"}
                  </p>
                  {m.role === "DRIVER" && (
                    <p className="text-xs text-muted mt-1">
                      Documents checked: {m.operatorDocuments.filter((d) => d.status === "VERIFIED").length} of {DOCUMENT_KINDS.length}
                    </p>
                  )}
                </div>
                <div className="max-w-sm">
                  {m.membership ? (
                    <p className="text-sm text-muted mb-3">Grandfathered: approving them raises no joining fee.</p>
                  ) : preview ? (
                    <p className="text-sm text-ink-2 mb-3">
                      Approving now charges a joining fee of <strong>{rands(preview.joiningFee)}</strong>
                      {preview.promotionId ? ` (${offer.promotion?.name})` : ""}; administration fees from {preview.adminFeeFromMonth}.
                    </p>
                  ) : null}
                  <ActionForm action={approveMemberAction} hidden={{ userId: m.id }} fields={[]} submitLabel="Approve" successMessage="Approved." />
                </div>
              </div>
            </Card>
          ))
        )}
      </section>

      <section className="space-y-4" aria-labelledby="members-heading">
        <h2 id="members-heading" className="text-base font-semibold text-ink">Approved members</h2>
        {approved.length === 0 && (
          <Card>
            <EmptyState title="No approved members yet" description="Approved drivers and riders appear here with their fees." />
          </Card>
        )}
        {approved.map((m) => (
          <Card key={m.id}>
            <div className="flex items-start justify-between gap-4 flex-wrap">
              <div>
                <p className="text-ink font-semibold">{m.name}</p>
                <p className="text-muted text-xs">
                  {m.role === "DRIVER" ? "Driver" : m.role === "ERRAND_AGENT" ? "Errand Agent" : "Scooter rider"}
                  {m.membership
                    ? m.membership.grandfathered
                      ? " · grandfathered, no joining fee"
                      : ` · joined ${saDate(m.membership.joinedAt)}, paid ${rands(Number(m.membership.joiningFee))} to join` +
                        (m.membership.promotion ? ` (${m.membership.promotion.name}, normally ${rands(Number(m.membership.normalJoiningFee))})` : "")
                    : " · approved before membership terms existed"}
                  {m.membership ? ` · administration fee from ${m.membership.adminFeeFromMonth}` : ""}
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap">
                {m.joiningOwed > 0 ? (
                  <Badge variant="warning">Joining fee {rands(m.joiningOwed)} unpaid · cannot go online</Badge>
                ) : (
                  <Badge variant="success">Joining fee settled</Badge>
                )}
                {m.adminOwed > 0 && <Badge variant="info">Administration {rands(m.adminOwed)} owed</Badge>}
                <Badge variant={m.owed > OWED_LIMIT_RANDS ? "danger" : m.owed >= OWED_LIMIT_RANDS * 0.8 ? "warning" : "neutral"}>
                  Towards the limit {rands(m.owed)} of {rands(OWED_LIMIT_RANDS)}
                </Badge>
              </div>
            </div>
            {(m.joiningOwed > 0 || m.adminOwed > 0) && (
              <details className="mt-4 text-sm">
                <summary className="text-ink-2 cursor-pointer font-medium">Record a joining or administration fee payment</summary>
                <div className="mt-3">
                  <ActionForm
                    action={recordMemberPaymentAction}
                    hidden={{ userId: m.id, entryKey: randomUUID() }}
                    submitLabel="Record payment"
                    successMessage="Payment recorded."
                    fields={[
                      {
                        name: "towards",
                        label: "Towards",
                        type: "select",
                        required: true,
                        defaultValue: m.joiningOwed > 0 ? "JOINING" : "ADMIN",
                        options: [
                          ...(m.joiningOwed > 0 ? [{ value: "JOINING", label: `Joining fee (${rands(m.joiningOwed)} left)` }] : []),
                          ...(m.adminOwed > 0 ? [{ value: "ADMIN", label: `Administration fees (${rands(m.adminOwed)} left)` }] : []),
                        ],
                      },
                      { name: "amount", label: "Amount (R)", type: "number", required: true },
                      {
                        name: "method",
                        label: "Paid by",
                        type: "select",
                        required: true,
                        options: [
                          { value: "EFT", label: "EFT" },
                          { value: "CASH", label: "Cash" },
                        ],
                      },
                      { name: "reference", label: "Reference", required: true, placeholder: "EFT reference, or cash receipt number" },
                    ]}
                  />
                </div>
              </details>
            )}
          </Card>
        ))}
        <p className="text-xs text-muted">Trip and delivery fees are recorded on the Operators page.</p>
      </section>
    </div>
  );
}
