import { CalendarClock, History, ReceiptText, Tag } from "lucide-react";
import { ADMIN_FEE_SOURCE, lastCompleteMonth, promotionRunning } from "@ride/db/membership";
import { recentMonths } from "@ride/db/owner";
import { prisma } from "@/lib/prisma";
import { requireCapability } from "@/lib/session";
import { currentOffer, rands, saDate, sastInput } from "@/lib/offer";
import { raiseAdminFeesAction, saveFeeScheduleAction, savePromotionAction } from "@/lib/member-actions";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { ActionForm } from "@/components/ActionForm";
import { OfferPrice } from "@/components/OfferPrice";

export const metadata = { title: "Fees and offer" };
export const dynamic = "force-dynamic";

/**
 * The membership fees as settings (backlog R6, ADR 0015): the normal plan as
 * versions, the offers with their dates, and raising a month's administration
 * fees. A new plan is a new row, so the history below is the record of what
 * was charged when; an offer's changes are in the audit log.
 */
export default async function FeesPage() {
  await requireCapability("fees.configure");
  const now = new Date();
  const offer = await currentOffer(now);

  const schedules = await prisma.feeSchedule.findMany({ orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }], take: 50 });
  const promotions = await prisma.promotion.findMany({
    orderBy: { startsAt: "desc" },
    take: 20,
    include: { _count: { select: { memberships: true } } },
  });
  const raised = await prisma.ledgerEntry.findMany({
    where: { kind: "ADMIN_FEE_DUE", sourceType: ADMIN_FEE_SOURCE },
    select: { sourceId: true, amount: true },
  });
  const byMonth = new Map<string, { count: number; total: number }>();
  for (const r of raised) {
    const month = r.sourceId?.split(":").pop() ?? "?";
    const m = byMonth.get(month) ?? { count: 0, total: 0 };
    m.count += 1;
    m.total += Number(r.amount);
    byMonth.set(month, m);
  }
  const months = recentMonths(now);
  const inForce = offer.schedule?.id;

  return (
    <div className="px-4 py-6 sm:px-6 lg:p-8 space-y-8 page-enter">
      <PageHeader title="Fees and offer" subtitle="The joining fee, the monthly administration fee, and the launch offer. Every figure here is a setting, never fixed in code." />

      <section className="space-y-3" aria-labelledby="now-heading">
        <h2 id="now-heading" className="text-sm font-semibold text-ink">In force now</h2>
        <OfferPrice offer={offer} />
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
        <Card>
          <h2 className="text-base font-semibold text-ink mb-1 flex items-center gap-2">
            <ReceiptText size={18} aria-hidden /> Change the normal fees
          </h2>
          <p className="text-sm text-muted mb-5">
            Saves a new version from the time you choose. Members already approved keep the joining fee they were charged;
            administration fees follow the version in force on the first day of each month.
          </p>
          <ActionForm
            action={saveFeeScheduleAction}
            submitLabel="Save new fees"
            successMessage="Saved as a new version."
            fields={[
              {
                name: "plan",
                label: "Plan",
                type: "select",
                required: true,
                defaultValue: "STANDARD",
                options: [
                  { value: "STANDARD", label: "Drivers and scooter riders" },
                  { value: "ERRAND_AGENT", label: "Errand Agents" },
                ],
              },
              { name: "joiningFee", label: "Joining fee (R)", type: "number", required: true, defaultValue: offer.schedule ? String(offer.schedule.joiningFee) : "" },
              { name: "adminFeeMonthly", label: "Administration fee a month (R)", type: "number", required: true, defaultValue: offer.schedule ? String(offer.schedule.adminFeeMonthly) : "" },
              { name: "effectiveFrom", label: "From", type: "datetime-local", hint: "Leave empty for now." },
              { name: "note", label: "Why", required: true, placeholder: "Such as: the owner's new prices for 2027" },
            ]}
          />
        </Card>

        <Card>
          <h2 className="text-base font-semibold text-ink mb-4 flex items-center gap-2">
            <History size={18} aria-hidden /> History of the normal fees
          </h2>
          {schedules.length === 0 ? (
            <EmptyState title="No fees set" description="Save the normal fees to start approving members." />
          ) : (
            <ul className="divide-y divide-line text-sm">
              {schedules.map((s) => (
                <li key={s.id} className="py-3 flex items-start justify-between gap-4">
                  <div>
                    <p className="text-ink font-medium tabular-nums">
                      {s.plan === "ERRAND_AGENT" ? "Errand Agents: " : "Drivers and riders: "}
                      {rands(Number(s.joiningFee))} to join · {rands(Number(s.adminFeeMonthly))} a month
                    </p>
                    <p className="text-muted text-xs">
                      from {saDate(s.effectiveFrom)}
                      {s.note ? ` · ${s.note}` : ""}
                    </p>
                  </div>
                  <span className="shrink-0 whitespace-nowrap">
                  {s.id === inForce ? (
                    <Badge variant="success">In force</Badge>
                  ) : s.effectiveFrom.getTime() > now.getTime() ? (
                    <Badge variant="info">Starts later</Badge>
                  ) : (
                    <Badge variant="neutral">Replaced</Badge>
                  )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <section className="space-y-4" aria-labelledby="offers-heading">
        <h2 id="offers-heading" className="text-base font-semibold text-ink flex items-center gap-2">
          <Tag size={18} aria-hidden /> Offers
        </h2>
        {promotions.map((p) => {
          const running = promotionRunning(p, now);
          return (
            <Card key={p.id}>
              <div className="flex items-start justify-between gap-4 flex-wrap mb-4">
                <div>
                  <p className="text-ink font-semibold">{p.name}</p>
                  <p className="text-muted text-xs">
                    {rands(Number(p.joiningFee))} to join, {p.freeAdminMonths} month{p.freeAdminMonths === 1 ? "" : "s"} free · {saDate(p.startsAt)} to {saDate(p.endsAt)} ·{" "}
                    {p._count.memberships} member{p._count.memberships === 1 ? "" : "s"} joined on it
                  </p>
                </div>
                <Badge variant={running ? "success" : p.startsAt.getTime() > now.getTime() ? "info" : "neutral"}>
                  {running ? "Running" : p.startsAt.getTime() > now.getTime() ? "Not started" : "Ended"}
                </Badge>
              </div>
              <details className="text-sm">
                <summary className="text-ink-2 cursor-pointer font-medium">Change this offer</summary>
                <p className="text-xs text-muted mt-2 mb-3">Members who already joined on it keep their terms.</p>
                <ActionForm
                  action={savePromotionAction}
                  hidden={{ promotionId: p.id }}
                  submitLabel="Save offer"
                  fields={[
                    { name: "name", label: "Name", required: true, defaultValue: p.name },
                    { name: "joiningFee", label: "Joining fee during the offer (R)", type: "number", required: true, defaultValue: String(Number(p.joiningFee)) },
                    { name: "freeAdminMonths", label: "Free months of administration fee", type: "number", required: true, defaultValue: String(p.freeAdminMonths) },
                    { name: "startsAt", label: "Starts", type: "datetime-local", required: true, defaultValue: sastInput(p.startsAt) },
                    { name: "endsAt", label: "Ends", type: "datetime-local", required: true, defaultValue: sastInput(p.endsAt) },
                  ]}
                />
              </details>
            </Card>
          );
        })}
        <Card>
          <h3 className="text-sm font-semibold text-ink mb-1">New offer</h3>
          <p className="text-sm text-muted mb-4">
            Filled in with the launch offer the owner chose on 19 December 2026: R150 to join and three months free. Its dates are yours to set.
          </p>
          <ActionForm
            action={savePromotionAction}
            submitLabel="Create offer"
            successMessage="Offer saved."
            fields={[
              { name: "name", label: "Name", required: true, defaultValue: "Launch offer" },
              { name: "joiningFee", label: "Joining fee during the offer (R)", type: "number", required: true, defaultValue: "150" },
              { name: "freeAdminMonths", label: "Free months of administration fee", type: "number", required: true, defaultValue: "3" },
              { name: "startsAt", label: "Starts", type: "datetime-local", required: true },
              { name: "endsAt", label: "Ends", type: "datetime-local", required: true },
            ]}
          />
        </Card>
      </section>

      <Card>
        <h2 className="text-base font-semibold text-ink mb-1 flex items-center gap-2">
          <CalendarClock size={18} aria-hidden /> Raise a month&apos;s administration fees
        </h2>
        <p className="text-sm text-muted mb-5">
          One fee for each member who worked that month and is past their free months. Running it again for the same month raises nothing
          new. A monthly schedule for this is planned; until then, raise each month after it ends.
        </p>
        <ActionForm
          action={raiseAdminFeesAction}
          submitLabel="Raise fees"
          successMessage="Done. The table below shows what was raised."
          fields={[
            {
              name: "month",
              label: "Month",
              type: "select",
              required: true,
              defaultValue: lastCompleteMonth(now),
              options: months.map((m) => ({ value: m, label: m })),
            },
          ]}
        />
        <table className="mt-6 w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted">
              <th className="py-2 font-medium">Month</th>
              <th className="py-2 font-medium text-right">Fees raised</th>
              <th className="py-2 font-medium text-right">Total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {months.slice(0, 6).map((m) => (
              <tr key={m}>
                <td className="py-2 text-ink">{m}</td>
                <td className="py-2 text-right tabular-nums">{byMonth.get(m)?.count ?? "not raised"}</td>
                <td className="py-2 text-right tabular-nums">{byMonth.has(m) ? rands(byMonth.get(m)!.total) : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
