import Link from "next/link";
import { AlertTriangle, Clock, HandCoins, MapPin, PiggyBank, Store, TrendingDown, Users, Wallet, Tag } from "lucide-react";
import {
  ACTIVITY_DROP,
  MIN_SHOWN_COUNT,
  PERIODS,
  REVENUE_SPLIT,
  SECTIONS,
  UNANSWERED_AFTER_MINUTES,
  ownerDashboard,
  ownerInsights,
  type Period,
  type Section,
} from "@ride/db/owner";
import { prisma } from "@/lib/prisma";
import { requireCapability } from "@/lib/session";
import { auditAdminRead } from "@/lib/audit";
import { rands, saDate } from "@/lib/offer";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { StatCard } from "@/components/ui/StatCard";
import { EmptyState } from "@/components/ui/EmptyState";

export const metadata = { title: "Owner dashboard" };
export const dynamic = "force-dynamic";

const PERIOD_LABELS: Record<Period, string> = { day: "Today", week: "This week", month: "This month" };
const SECTION_LABELS: Record<Section, string> = {
  RIDE_DAY: "Everyday rides, day",
  RIDE_NIGHT: "Everyday rides, night",
  RIDE_UNTIMED: "Everyday rides, start not recorded",
  GROUP_TRIP: "Event trips",
  DELIVERY: "Deliveries",
  ERRAND_SHOPPING: "Errand Agent shopping fees",
  ERRAND_PHARMACY: "Pharmacy service fees",
};
const KIND_LABELS = { DRIVER: "Driver", RIDER: "Scooter rider", ERRAND_AGENT: "Errand Agent", PHARMACY: "Partner pharmacy" } as const;
const hour = (h: number) => `${String(h).padStart(2, "0")}:00 to ${String((h + 1) % 24).padStart(2, "0")}:00`;

/** A rule's name beside what it found, so nothing here reads as a model's prediction (PRACTICES ML-6). */
function Basis({ children }: { children: React.ReactNode }) {
  return <p className="text-xs text-muted mt-3 border-t border-line pt-3">Rule, not a model: {children}</p>;
}

/**
 * The owner's dashboard (backlog R6): what came in, what went to members, our
 * cut, the membership fees, the launch offer's cost, who is near the R500 limit,
 * and three insights that are rules. Every figure is read from the database on
 * this request (`@ride/db/owner`); with a quiet demo database it looks quiet,
 * which is the truth.
 */
export default async function OwnerDashboardPage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const session = await requireCapability("owner.dashboard");
  const requested = (await searchParams).period;
  const period: Period = PERIODS.includes(requested as Period) ? (requested as Period) : "month";
  const now = new Date();
  const data = await ownerDashboard(prisma, period, now);
  const insights = await ownerInsights(prisma, now);
  await auditAdminRead(session, "OwnerDashboard", data.members.length);

  const membershipCollected = data.joiningFees.collectedInPeriod + data.adminFees.collectedInPeriod;
  const working = data.members.filter((m) => m.jobs > 0);

  return (
    <div className="px-4 py-6 sm:px-6 lg:p-8 space-y-8 page-enter">
      <PageHeader
        title="Owner dashboard"
        subtitle={`${PERIOD_LABELS[period]}, from ${saDate(data.from)}. Every figure is counted from the database now.`}
        action={
          <nav aria-label="Period" className="inline-flex rounded-pill border border-line bg-canvas p-1">
            {PERIODS.map((p) => (
              <Link
                key={p}
                href={`/dashboard/owner?period=${p}`}
                aria-current={p === period ? "page" : undefined}
                className={`press rounded-pill px-4 min-h-11 inline-flex items-center text-sm font-medium ${p === period ? "bg-ink text-on-ink" : "text-ink-2 hover:bg-surface"}`}
              >
                {PERIOD_LABELS[p]}
              </Link>
            ))}
          </nav>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          icon={PiggyBank}
          color="emerald"
          label="Our share, 30% of jobs"
          value={rands(data.total.ourFees)}
          sub={`${rands(data.split.earned.reserve)} running costs · ${rands(data.split.earned.profit)} profit`}
        />
        <StatCard icon={Wallet} color="blue" label="Members' earnings, 70%" value={rands(data.total.toMembers)} sub={`of ${rands(data.total.gross)} paid by customers, ${data.total.jobs} jobs`} />
        <StatCard icon={HandCoins} color="purple" label="Membership fees collected" value={rands(membershipCollected)} sub={`joining ${rands(data.joiningFees.collectedInPeriod)}, admin ${rands(data.adminFees.collectedInPeriod)}`} />
        <StatCard icon={Tag} color="amber" label="Launch offer has cost" value={rands(data.promotion.total)} sub={`${data.promotion.members} member${data.promotion.members === 1 ? "" : "s"} joined on an offer, all time`} />
      </div>

      <p className="text-sm text-muted">
        When people ask, where nobody answers and what the next two weeks may bring: <Link href="/dashboard/analytics" className="underline underline-offset-2 text-ink">Analytics</Link>.
      </p>

      <div className="grid grid-cols-1 gap-6">
        <Card>
          <h2 className="text-base font-semibold text-ink mb-4">By section</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[520px]">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th className="py-2 font-medium">Section</th>
                  <th className="py-2 font-medium text-right">Jobs</th>
                  <th className="py-2 font-medium text-right">Customers paid</th>
                  <th className="py-2 font-medium text-right">Our share</th>
                  <th className="py-2 font-medium text-right">Members earned</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line tabular-nums">
                {SECTIONS.filter((section) => section !== "RIDE_UNTIMED" || data.sections.RIDE_UNTIMED.jobs > 0).map((section) => (
                  <tr key={section}>
                    <td className="py-2.5 text-ink">{SECTION_LABELS[section]}</td>
                    <td className="py-2.5 text-right">{data.sections[section].jobs}</td>
                    <td className="py-2.5 text-right">{rands(data.sections[section].gross)}</td>
                    <td className="py-2.5 text-right">{rands(data.sections[section].ourFees)}</td>
                    <td className="py-2.5 text-right">{rands(data.sections[section].toMembers)}</td>
                  </tr>
                ))}
                <tr className="font-semibold text-ink">
                  <td className="py-2.5">All</td>
                  <td className="py-2.5 text-right">{data.total.jobs}</td>
                  <td className="py-2.5 text-right">{rands(data.total.gross)}</td>
                  <td className="py-2.5 text-right">{rands(data.total.ourFees)}</td>
                  <td className="py-2.5 text-right">{rands(data.total.toMembers)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted mt-3">
            Our share is the fee each job wrote to the ledger. Night is 19:30 to 06:00 by when the ride started, for this view only: no night rate is set
            (R7 is planned).
          </p>

          <h3 className="text-sm font-semibold text-ink mt-6 mb-3">Our share, split</h3>
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs text-muted">
                <th className="py-2 font-medium" />
                <th className="py-2 font-medium text-right">Running costs ({REVENUE_SPLIT.runningCostPoints} of {REVENUE_SPLIT.feePoints} points)</th>
                <th className="py-2 font-medium text-right">Profit ({REVENUE_SPLIT.feePoints - REVENUE_SPLIT.runningCostPoints} points)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line tabular-nums">
              <tr>
                <td className="py-2.5 text-ink">Fees on this period&apos;s jobs</td>
                <td className="py-2.5 text-right">{rands(data.split.earned.reserve)}</td>
                <td className="py-2.5 text-right">{rands(data.split.earned.profit)}</td>
              </tr>
              <tr>
                <td className="py-2.5 text-ink">Trip fees paid to us in this period</td>
                <td className="py-2.5 text-right">{rands(data.split.collected.reserve)}</td>
                <td className="py-2.5 text-right">{rands(data.split.collected.profit)}</td>
              </tr>
            </tbody>
          </table>
          <p className="text-xs text-muted mt-3">
            The owner&apos;s split of 19 December 2026: running costs are cloud, SMS, maps and the domain. A view of the same fees, not money moved.
          </p>
        </Card>

        <Card>
          <h2 className="text-base font-semibold text-ink mb-4">Membership fees and the offer</h2>
          <dl className="grid grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-4 text-sm">
            <div>
              <dt className="text-xs text-muted">Joining fees collected, all time</dt>
              <dd className="text-ink font-semibold tabular-nums">{rands(data.joiningFees.collectedAllTime)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Joining fees outstanding</dt>
              <dd className="text-ink font-semibold tabular-nums">{rands(data.joiningFees.outstanding)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Administration fees collected, all time</dt>
              <dd className="text-ink font-semibold tabular-nums">{rands(data.adminFees.collectedAllTime)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Administration fees outstanding</dt>
              <dd className="text-ink font-semibold tabular-nums">{rands(data.adminFees.outstanding)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Offer: joining discounts given</dt>
              <dd className="text-ink font-semibold tabular-nums">{rands(data.promotion.joiningDiscount)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Offer: free months worked</dt>
              <dd className="text-ink font-semibold tabular-nums">
                {data.promotion.freeMonthsUsed} ({rands(data.promotion.adminFeesWaived)} not charged)
              </dd>
            </div>
          </dl>
          <p className="text-xs text-muted mt-4">A free month counts only when the member worked in it: a month they did not work would not have been charged.</p>
        </Card>
      </div>

      <Card>
        <h2 className="text-base font-semibold text-ink mb-1 flex items-center gap-2">
          <AlertTriangle size={18} aria-hidden /> Near the {rands(data.limit)} limit
        </h2>
        <p className="text-sm text-muted mb-4">Members who owe 80% of the limit or more, counting trip fees and administration fees. Above the limit they take no new work.</p>
        {data.nearLimit.length === 0 ? (
          <p className="text-sm text-ink-2">Nobody is near the limit.</p>
        ) : (
          <ul className="divide-y divide-line text-sm">
            {data.nearLimit.map((m) => (
              <li key={m.userId} className="py-2.5 flex justify-between gap-4">
                <span className="text-ink">{m.name}</span>
                <Badge variant={m.owed > data.limit ? "danger" : "warning"}>
                  owes {rands(m.owed)}
                  {m.owed > data.limit && m.kind !== "PHARMACY" ? " · paused" : ""}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card padding="none">
        <div className="p-5 md:p-6 pb-0 md:pb-0">
          <h2 className="text-base font-semibold text-ink flex items-center gap-2">
            <Users size={18} aria-hidden /> Members, {PERIOD_LABELS[period].toLowerCase()}
          </h2>
          <p className="text-sm text-muted mt-1">{working.length} of {data.members.length} members completed a job in this period.</p>
        </div>
        {data.members.length === 0 ? (
          <EmptyState title="No members yet" description="Register drivers and riders on the Members page." />
        ) : (
          <div className="overflow-x-auto p-5 md:p-6">
            <table className="w-full text-sm min-w-[760px]">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th className="py-2 font-medium">Member</th>
                  <th className="py-2 font-medium text-right">Jobs</th>
                  <th className="py-2 font-medium text-right">Earned</th>
                  <th className="py-2 font-medium text-right">Our 30%</th>
                  <th className="py-2 font-medium text-right">Fees paid</th>
                  <th className="py-2 font-medium text-right">Owes</th>
                  <th className="py-2 pl-6 font-medium">Terms</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line tabular-nums">
                {data.members.map((m) => (
                  <tr key={m.userId}>
                    <td className="py-2.5">
                      <span className="text-ink font-medium">{m.name}</span>
                      <span className="block text-xs text-muted">{KIND_LABELS[m.kind]}{m.approved ? "" : " · waiting"}</span>
                    </td>
                    <td className="py-2.5 text-right">{m.jobs}</td>
                    <td className="py-2.5 text-right">{rands(m.toMembers)}</td>
                    <td className="py-2.5 text-right">{rands(m.ourFees)}</td>
                    <td className="py-2.5 text-right">{rands(m.tripFeesPaid + m.joiningPaid + m.adminPaid)}</td>
                    <td className="py-2.5 text-right">
                      {rands(m.owed + Math.max(0, m.joiningOutstanding))}
                      {m.joiningOutstanding > 0 && <span className="block text-xs text-warn">joining {rands(m.joiningOutstanding)}</span>}
                    </td>
                    <td className="py-2.5 pl-6 text-xs text-muted">
                      {m.grandfathered ? "Grandfathered" : m.promotionName ? `${m.promotionName}, ${m.freeAdminMonths} months free` : m.joinedAt ? "Normal plan" : "No terms yet"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-xs text-muted mt-3">Earned is what customers paid, less our cut. Fees paid and Owes are all time.</p>
          </div>
        )}
      </Card>

      <section className="space-y-4" aria-labelledby="insights-heading">
        <div>
          <h2 id="insights-heading" className="text-base font-semibold text-ink">Insights, the last {insights.windowDays} days</h2>
          <p className="text-sm text-muted">Each is a rule over counts, named under it. Groups of fewer than {MIN_SHOWN_COUNT} are not shown.</p>
        </div>
        <div className="grid gap-6 lg:grid-cols-2">
          <Card>
            <h3 className="text-sm font-semibold text-ink flex items-center gap-2"><Clock size={16} aria-hidden /> Busiest hours</h3>
            {insights.busiestHours.length === 0 ? (
              <p className="text-sm text-muted mt-3">Not enough requests yet.</p>
            ) : (
              <ul className="mt-3 space-y-1.5 text-sm">
                {insights.busiestHours.map((h) => (
                  <li key={h.key} className="flex justify-between"><span>{hour(h.key)}</span><span className="tabular-nums text-ink font-medium">{h.count} requests</span></li>
                ))}
              </ul>
            )}
            <Basis>ride requests and orders counted by the hour they were made, South African time.</Basis>
          </Card>

          <Card>
            <h3 className="text-sm font-semibold text-ink flex items-center gap-2"><MapPin size={16} aria-hidden /> Busiest pickup areas and stores</h3>
            {insights.busiestAreas.length === 0 && insights.busiestStores.length === 0 ? (
              <p className="text-sm text-muted mt-3">Not enough requests yet.</p>
            ) : (
              <ul className="mt-3 space-y-1.5 text-sm">
                {insights.busiestAreas.map((a) => (
                  <li key={a.key} className="flex justify-between"><span>Square near {a.key}</span><span className="tabular-nums text-ink font-medium">{a.count} pickups</span></li>
                ))}
                {insights.busiestStores.map((s) => (
                  <li key={s.key} className="flex justify-between"><span className="flex items-center gap-1.5"><Store size={14} aria-hidden /> {s.key}</span><span className="tabular-nums text-ink font-medium">{s.count} orders</span></li>
                ))}
              </ul>
            )}
            <Basis>pickups counted by a square of about 1 km, never an address; orders counted by store.</Basis>
          </Card>

          <Card>
            <h3 className="text-sm font-semibold text-ink flex items-center gap-2"><AlertTriangle size={16} aria-hidden /> Requests nobody answered</h3>
            <p className="text-sm text-ink-2 mt-3">
              {insights.unanswered.rides} ride{insights.unanswered.rides === 1 ? "" : "s"} and {insights.unanswered.deliveries} deliver{insights.unanswered.deliveries === 1 ? "y" : "ies"} found no member.
            </p>
            {(insights.unanswered.hours.length > 0 || insights.unanswered.areas.length > 0) && (
              <ul className="mt-2 space-y-1.5 text-sm">
                {insights.unanswered.hours.map((h) => (
                  <li key={`h${h.key}`} className="flex justify-between"><span>{hour(h.key)}</span><span className="tabular-nums">{h.count}</span></li>
                ))}
                {insights.unanswered.areas.map((a) => (
                  <li key={`a${a.key}`} className="flex justify-between"><span>Square near {a.key}</span><span className="tabular-nums">{a.count}</span></li>
                ))}
              </ul>
            )}
            <Basis>
              a ride never accepted and cancelled, or waiting over {UNANSWERED_AFTER_MINUTES.RIDE} minutes; a delivery with no rider after {UNANSWERED_AFTER_MINUTES.DELIVERY} minutes. Where
              these gather, more members are needed.
            </Basis>
          </Card>

          <Card>
            <h3 className="text-sm font-semibold text-ink flex items-center gap-2"><TrendingDown size={16} aria-hidden /> Members working less</h3>
            {insights.activityDrops.length === 0 ? (
              <p className="text-sm text-muted mt-3">Nobody&apos;s work has dropped by half.</p>
            ) : (
              <ul className="mt-3 space-y-1.5 text-sm">
                {insights.activityDrops.map((d) => (
                  <li key={d.userId} className="flex justify-between"><span>{d.name}</span><span className="tabular-nums">{d.earlier} jobs, then {d.recent}</span></li>
                ))}
              </ul>
            )}
            <Basis>
              {ACTIVITY_DROP.basis}: at least {ACTIVITY_DROP.minEarlierJobs} jobs in the {ACTIVITY_DROP.windowDays} days before the last {ACTIVITY_DROP.windowDays}, and half as many or fewer since. A churn
              model is PLANNED: it is not trained until {insights.churnModel.threshold.members} members have {insights.churnModel.threshold.weeks} weeks of history
              (now {insights.churnModel.membersWithHistory}).
            </Basis>
          </Card>
        </div>
      </section>
    </div>
  );
}
