import Link from "next/link";
import { ANALYTICS, ANALYTICS_LANES, TIMES, ownerAnalytics, type AnalyticsLane, type AreaRow, type LaneFigures, type Outcome, type OwnerAnalytics } from "@ride/db/analytics";
import { FORECAST } from "@ride/db/forecast";
import { CHURN_MODEL_THRESHOLD, MIN_SHOWN_COUNT, REVENUE_SPLIT, UNANSWERED_AFTER_MINUTES } from "@ride/db/owner";
import { prisma } from "@/lib/prisma";
import { requireCapability } from "@/lib/session";
import { auditAdminRead } from "@/lib/audit";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card } from "@/components/ui/Card";
import { ForecastChart } from "@/components/analytics/ForecastChart";
import { HourMap, type HourMapView } from "@/components/analytics/HourMap";

export const metadata = { title: "Analytics" };
export const dynamic = "force-dynamic";

const LANES: Record<AnalyticsLane, { label: string; done: string; worker: string; workers: string }> = {
  rides: { label: "Rides", done: "Rides completed", worker: "driver", workers: "drivers" },
  deliveries: { label: "Deliveries", done: "Orders delivered", worker: "scooter rider", workers: "scooter riders" },
};
const DAY_NAMES = ["Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays", "Sundays"];
/** The arrival-time model's own threshold (scripts/train_eta_model.py). */
const ETA_TRIPS = 200;

const whole = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
const money = (n: number) => `R${whole(n)}`;
const share = (part: number, all: number) => (all ? (part / all) * 100 : 0);
const month = (key: string) => new Intl.DateTimeFormat("en-ZA", { month: "long", timeZone: "UTC" }).format(new Date(`${key}-01T00:00:00Z`));

function Heading({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="mb-4">
      <h2 className="font-display font-extrabold text-xl tracking-[-0.025em] text-ink">{title}</h2>
      {children ? <p className="text-sm text-muted mt-1 max-w-3xl">{children}</p> : null}
    </div>
  );
}

/** What stands behind the figures above it: a count, a rule or the model (PRACTICES ML-6). */
function Basis({ children }: { children: React.ReactNode }) {
  return <p className="text-xs text-muted mt-4 border-t border-line pt-3">{children}</p>;
}

/** How far along the data is, instead of an empty chart or a guess. */
function NotYet({ have, need, unit, children }: { have: number; need: number; unit: string; children?: React.ReactNode }) {
  return (
    <div>
      <p className="text-sm font-semibold text-ink">Not enough yet: {have} of {need} {unit}</p>
      <div className="bar-track h-2.5 rounded-pill mt-3 max-w-sm overflow-hidden" aria-hidden>
        <div className="bar-progress h-full rounded-pill" style={{ width: `${Math.min(100, share(have, need))}%` }} />
      </div>
      {children ? <p className="text-sm text-muted mt-3 max-w-prose">{children}</p> : null}
    </div>
  );
}

function Figure({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-panel surface s-plain p-5 md:p-6">
      <p className="text-sm font-medium text-muted">{label}</p>
      <p className="font-display font-extrabold text-[34px] leading-none text-ink mt-3 tabular-nums tracking-[-0.035em]">{value}</p>
      <p className="text-sm text-ink-2 mt-2">{sub}</p>
    </div>
  );
}

const against = (now: number, before: number | undefined, unit = "than the 8 weeks before") => {
  if (before === undefined || before === 0) return null;
  const change = Math.round(((now - before) / before) * 100);
  return change === 0 ? "The same as the 8 weeks before" : `${Math.abs(change)}% ${change > 0 ? "more" : "fewer"} ${unit}`;
};

/** The page's finding, in one sentence a person can act on. */
function finding(a: OwnerAnalytics): { title: string; text: string } {
  const { worker } = LANES[a.lane];
  if (!a.enough) {
    return {
      title: a.figures.requests === 0 ? "Nothing to count yet" : "Too early to see a pattern",
      text: `${a.figures.requests} request${a.figures.requests === 1 ? "" : "s"} in the last ${ANALYTICS.windowWeeks} weeks. This page fills up as people use the app, and shows only real numbers.`,
    };
  }
  if (!a.worst) return { title: "Almost every request is answered", text: `Fewer than ${MIN_SHOWN_COUNT} requests found no ${worker} at any one time of the week.` };
  const time = TIMES.find((t) => t.key === a.worst!.key)!;
  return {
    title: `${time.many} lose the most requests`,
    text: `${a.worst.unanswered} of ${a.worst.requests} found no ${worker} in the last ${ANALYTICS.windowWeeks} weeks. That is ${Math.round(share(a.worst.unanswered, a.figures.unanswered))}% of all the requests nobody answered.`,
  };
}

function hourViews(a: OwnerAnalytics): HourMapView[] {
  const { workers } = LANES[a.lane];
  const few = (n: number) => (n === 0 ? "none" : n < MIN_SHOWN_COUNT ? `fewer than ${MIN_SHOWN_COUNT}` : String(n));
  const floor = (n: number) => (n < MIN_SHOWN_COUNT ? null : n);
  const views: HourMapView[] = [
    {
      key: "requests",
      label: "Requests",
      note: `Darker is busier. Requests in the last ${ANALYTICS.windowWeeks} weeks by the hour they were made, South African time. Fewer than ${MIN_SHOWN_COUNT} stay blank.`,
      values: a.grid.map((d) => d.map((c) => floor(c.requests))),
      words: a.grid.map((d) => d.map((c) => `${few(c.requests)} in ${ANALYTICS.windowWeeks} weeks`)),
    },
    {
      key: "unanswered",
      label: "Not answered",
      note: `Darker is more requests that found nobody: ${a.lane === "rides" ? `cancelled before anyone accepted, or waiting over ${UNANSWERED_AFTER_MINUTES.RIDE} minutes` : `no rider ${UNANSWERED_AFTER_MINUTES.DELIVERY} minutes after the shop accepted`}.`,
      values: a.grid.map((d) => d.map((c) => floor(c.unanswered))),
      words: a.grid.map((d) => d.map((c) => `${few(c.unanswered)} of ${few(c.requests)} not answered`)),
    },
  ];
  if (a.onRoad.ready) {
    views.push({
      key: "road",
      label: "On the road",
      note: `Darker is more ${workers}. The average number online or on a job in that hour, since we began recording it. Set it beside "Not answered" to see where more are needed.`,
      values: a.onRoad.grid.map((d) => d.map((v) => (v < 0.05 ? null : v))),
      words: a.onRoad.grid.map((d) => d.map((v) => `${v.toFixed(1)} on average`)),
    });
  }
  return views;
}

const REASONS: Record<Exclude<Outcome, "DONE" | "OPEN">, (lane: AnalyticsLane) => string> = {
  NOBODY: (lane) => `No ${LANES[lane].worker} came`,
  CUSTOMER: () => "Customer cancelled",
  MEMBER: () => "Driver cancelled",
  STORE: () => "Shop said no, or did not answer",
  TEAM: () => "Cancelled by our team",
};

/** A share that lost, on a step of amber; the number is always printed, so the colour is never alone. */
function AreaCell({ row, time }: { row: AreaRow; time: (typeof TIMES)[number]["key"] }) {
  const c = row.times[time];
  if (c.unanswered < MIN_SHOWN_COUNT) return <span className="block rounded-lg py-2 bg-ink/[0.04] text-muted">{c.unanswered === 0 ? "none" : "few"}</span>;
  const lost = share(c.unanswered, c.requests);
  const step = lost >= 40 ? "bg-warn text-on-ink font-semibold" : lost >= 20 ? "bg-warn/30 text-ink font-semibold" : "bg-warn/12 text-ink font-semibold";
  return <span className={`block rounded-lg py-2 ${step}`} title={`${c.unanswered} of ${c.requests} requests`}>{Math.round(lost)}%</span>;
}

/**
 * The owner's analytics (the sample the owner approved on 28 December 2026). It answers: when do we
 * lose requests, where, why, what to do about it, and what the next two weeks may bring. Real
 * numbers only: a part without enough data says how much it has. The counting is
 * `@ride/db/analytics`, the forecast `@ride/db/forecast` (docs/ai/demand-forecast.md).
 */
export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const session = await requireCapability("owner.dashboard");
  const requested = (await searchParams).show as AnalyticsLane;
  const lane: AnalyticsLane = ANALYTICS_LANES.includes(requested) ? requested : "rides";
  const now = new Date();
  const a = await ownerAnalytics(prisma, lane, now);
  const longMembers = await prisma.membership.count({ where: { joinedAt: { lte: new Date(now.getTime() - CHURN_MODEL_THRESHOLD.weeks * 7 * 86_400_000) } } });
  const ridesDone = await prisma.ride.count({ where: { status: "COMPLETED" } });
  await auditAdminRead(session, "OwnerAnalytics", a.figures.requests);

  const { worker, workers } = LANES[lane];
  const head = finding(a);
  const f = a.figures;
  const b: LaneFigures | null = a.before;
  const lost = a.reasons.reduce((n, r) => n + r.count, 0);
  const forecast = a.forecast;
  const rulesWin = forecast.ready && forecast.method === "rule";
  const followed = a.cohorts.filter((c) => c.back !== null && c.back.length > 0);
  const laterMonths = Math.max(0, ...followed.map((c) => c.back!.length));

  const waiting = [
    ...(forecast.ready ? [] : [{ what: "Two-week forecast and our share", have: Math.min(forecast.weeks, FORECAST.minWeeks), need: FORECAST.minWeeks, unit: "full weeks of requests" }]),
    ...(a.onRoad.ready ? [] : [{ what: `When ${workers} are on the road`, have: a.onRoad.days, need: ANALYTICS.minOnlineDays, unit: "days recorded" }]),
    ...(ridesDone >= ETA_TRIPS ? [] : [{ what: "Better arrival times", have: ridesDone, need: ETA_TRIPS, unit: "completed rides" }]),
    ...(longMembers >= CHURN_MODEL_THRESHOLD.members ? [] : [{ what: "Which members may stop working", have: longMembers, need: CHURN_MODEL_THRESHOLD.members, unit: `members with ${CHURN_MODEL_THRESHOLD.weeks} weeks behind them` }]),
  ];

  return (
    <div className="px-4 py-6 sm:px-6 lg:p-8 space-y-6 page-enter">
      <PageHeader
        title="Analytics"
        action={
          <nav aria-label="What to show" className="flex gap-1.5">
            {ANALYTICS_LANES.map((l) => (
              <Link
                key={l}
                href={`/dashboard/analytics?show=${l}`}
                aria-current={l === lane ? "page" : undefined}
                className={`press inline-flex items-center h-11 xl:h-9 px-4 rounded-pill text-sm ${l === lane ? "bg-canvas text-ink font-semibold" : "bg-deep-raised text-canvas hover:bg-deep-line"}`}
              >
                {LANES[l].label}
              </Link>
            ))}
          </nav>
        }
      >
        <p className="font-display font-extrabold text-[26px] md:text-[34px] leading-[1.08] tracking-[-0.03em] mt-6 max-w-[24ch]">{head.title}</p>
        <p className="text-on-deep text-[15px] mt-3 max-w-2xl">{head.text}</p>
      </PageHeader>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Figure label={`Requests, ${ANALYTICS.windowWeeks} weeks`} value={whole(f.requests)} sub={against(f.requests, b?.requests) ?? "Every request, finished or not"} />
        <Figure
          label="Nobody answered"
          value={f.requests ? `${share(f.unanswered, f.requests).toFixed(1)}%` : "None"}
          sub={`${whole(f.unanswered)} request${f.unanswered === 1 ? "" : "s"}${b ? `, was ${share(b.unanswered, b.requests).toFixed(1)}%` : ""}`}
        />
        <Figure label={LANES[lane].done} value={whole(f.done)} sub={f.requests ? `${Math.round(share(f.done, f.requests))} of every 100 requests` : "None yet"} />
        <Figure label="Our share, 30%" value={money(f.ourShare)} sub={f.done ? `R${(f.ourShare / f.done).toFixed(2)} a ${lane === "rides" ? "ride" : "delivery"} on average` : "From the ledger's fee on each job"} />
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <Heading title="The next two weeks">Requests a day: what happened, and what to expect.</Heading>
          {forecast.ready ? (
            <>
              <ForecastChart recent={a.recent} forecast={forecast} />
              <Basis>
                {rulesWin ? (
                  <><b className="text-ink">A rule, not a model:</b> the same as each weekday last week. The model missed by more, so it is not shown.</>
                ) : (
                  <><b className="text-ink">A model:</b> Poisson regression on the weekday, the days around payday and growth. It does not know about holidays or events.</>
                )}
              </Basis>
            </>
          ) : forecast.reason === "weeks" ? (
            <NotYet have={forecast.weeks} need={FORECAST.minWeeks} unit="full weeks of requests">
              The forecast learns the pattern of a week. With less than this it would be guessing, so it does not run.
            </NotYet>
          ) : (
            <p className="text-sm text-ink-2">There are {forecast.weeks} weeks to learn from, but under one request a day. A forecast needs more than that.</p>
          )}
        </Card>

        <Card>
          <Heading title="Can you trust it?">
            {forecast.ready ? `Average miss a day, in requests, on ${forecast.tests.length} fortnights it had not seen.` : "The forecast will be marked before you see it."}
          </Heading>
          {forecast.ready ? (
            <>
              <dl className="space-y-3 text-sm">
                {[
                  { name: "The model", miss: forecast.modelMiss, on: !rulesWin },
                  { name: "Same as last week", miss: forecast.ruleMiss, on: rulesWin },
                ].map((r) => (
                  <div key={r.name}>
                    <div className="flex justify-between"><dt className="text-ink-2">{r.name}{r.on ? " (shown)" : ""}</dt><dd className="font-semibold text-ink tabular-nums">{r.miss.toFixed(1)}</dd></div>
                    <div className="h-3 mt-1.5" aria-hidden><div className={`h-full rounded-r-[4px] ${r.on ? "bg-brand" : "bg-subtle"}`} style={{ width: `${share(r.miss, Math.max(forecast.modelMiss, forecast.ruleMiss))}%` }} /></div>
                  </div>
                ))}
              </dl>
              <Basis>A smaller miss is better. If the simple rule wins, this page shows the simple rule.</Basis>
            </>
          ) : (
            <p className="text-sm text-ink-2">
              Each time this page opens, the forecast is tested on past weeks it was not shown, against a simple rule: the same as last week. Whichever misses by less is used, and both scores appear here.
            </p>
          )}
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2 min-w-0">
          <Heading title="When people ask, and when nobody answers">Each square is one hour of one weekday.</Heading>
          {a.enough ? (
            <HourMap views={hourViews(a)} />
          ) : (
            <NotYet have={f.requests} need={ANALYTICS.minRequests} unit={`requests in ${ANALYTICS.windowWeeks} weeks`}>
              A few requests spread over 168 hours say nothing about a usual week.
            </NotYet>
          )}
        </Card>

        <Card surface="lead">
          <Heading title="What to do about it" />
          {!a.enough ? (
            <p className="text-sm text-ink-2">Advice starts once there is a pattern to work from.</p>
          ) : a.advice.length === 0 ? (
            <p className="text-sm text-ink-2">No part of the week loses a request every week. There is nothing to change.</p>
          ) : (
            <ul className="space-y-4">
              {a.advice.map((s) => (
                <li key={`${s.weekday}-${s.shift}`}>
                  <p className="font-semibold text-ink text-lg leading-snug">{s.more} more {s.more === 1 ? worker : workers} on {DAY_NAMES[s.weekday]}</p>
                  <p className="text-sm text-ink-2 mt-0.5">{s.shift}. About {Math.round(s.lostPerWeek)} request{Math.round(s.lostPerWeek) === 1 ? "" : "s"} a week find nobody.</p>
                </li>
              ))}
            </ul>
          )}
          <Basis><b className="text-ink">A rule, not a model:</b> lost requests in a six-hour shift, divided by the {ANALYTICS.jobsPerShift} jobs one {worker} can do in it, rounded up. The {ANALYTICS.jobsPerShift} is our estimate.</Basis>
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-5">
        <Card className="xl:col-span-3 min-w-0">
          <Heading title="Where nobody answers">{lane === "rides" ? "By where the ride would start." : "By where the order was going."} Requests that found no {worker}, out of all requests at that time.</Heading>
          {a.areas.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[580px]">
                <thead>
                  <tr className="text-xs text-muted align-bottom">
                    <th scope="col" className="pb-2 pr-3 font-medium text-left">Area</th>
                    {TIMES.map((t) => <th key={t.key} scope="col" className="pb-2 px-1 font-medium">{t.label}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {a.areas.map((row) => (
                    <tr key={row.area ?? ""}>
                      <th scope="row" className="py-1 pr-3 text-left font-semibold text-ink">{row.area ? `Near ${row.area}` : "Elsewhere"}<span className="block text-xs font-normal text-muted">{row.requests} requests</span></th>
                      {TIMES.map((t) => <td key={t.key} className="p-1 text-center"><AreaCell row={row} time={t.key} /></td>)}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <NotYet have={f.requests} need={ANALYTICS.minRequests} unit={`requests in ${ANALYTICS.windowWeeks} weeks`} />
          )}
          <Basis>An area is the nearest complex, venue or pickup point within {ANALYTICS.areaKm} km, never an address. &ldquo;Few&rdquo; is fewer than {MIN_SHOWN_COUNT}. An area with fewer than {MIN_SHOWN_COUNT} requests is not listed. Evening is 17:00 to 23:00, night 23:00 to 05:00.</Basis>
        </Card>

        <Card className="xl:col-span-2">
          <Heading title={lane === "rides" ? "Why requests do not become rides" : "Why orders are not delivered"}>{a.enough ? `${whole(lost)} of ${whole(f.requests)} requests in ${ANALYTICS.windowWeeks} weeks.` : undefined}</Heading>
          {!a.enough ? (
            <NotYet have={f.requests} need={ANALYTICS.minRequests} unit={`requests in ${ANALYTICS.windowWeeks} weeks`} />
          ) : a.reasons.length === 0 ? (
            <p className="text-sm text-ink-2">Every request was completed.</p>
          ) : (
            <dl className="space-y-3 text-sm">
              {a.reasons.map((r) => (
                <div key={r.outcome}>
                  <div className="flex justify-between gap-3"><dt className="text-ink-2">{REASONS[r.outcome](lane)}</dt><dd className="font-semibold text-ink tabular-nums">{r.count < MIN_SHOWN_COUNT ? "few" : whole(r.count)}</dd></div>
                  <div className="h-3 mt-1.5" aria-hidden><div className={`h-full rounded-r-[4px] ${r.outcome === "NOBODY" ? "bg-warn" : "bg-subtle"}`} style={{ width: `${share(Math.max(r.count, MIN_SHOWN_COUNT), Math.max(a.reasons[0]!.count, MIN_SHOWN_COUNT))}%` }} /></div>
                </div>
              ))}
            </dl>
          )}
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-5">
        <Card className="xl:col-span-3 min-w-0">
          <Heading title="Do customers come back?">Of the people whose first {lane === "rides" ? "ride" : "order"} was in each month, how many out of 100 came back in the months after.</Heading>
          {followed.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm min-w-[460px]">
                <thead>
                  <tr className="text-xs text-muted">
                    <th scope="col" className="pb-2 pr-3 font-medium text-left">First month</th>
                    <th scope="col" className="pb-2 pr-3 font-medium text-right">People</th>
                    {Array.from({ length: laterMonths }, (_, i) => <th key={i} scope="col" className="pb-2 px-1 font-medium">+{i + 1} month{i ? "s" : ""}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {followed.map((c) => (
                    <tr key={c.month}>
                      <th scope="row" className="py-1 pr-3 text-left font-semibold text-ink">{month(c.month)}</th>
                      <td className="py-1 pr-3 text-right">{whole(c.people)}</td>
                      {Array.from({ length: laterMonths }, (_, i) => {
                        const v = c.back![i];
                        return <td key={i} className="p-1 text-center">{v === undefined ? null : <span className={`block rounded-lg py-2 font-semibold ${v >= 50 ? "bg-brand-strong text-on-ink" : v >= 25 ? "bg-brand/30 text-ink" : "bg-brand/12 text-ink"}`}>{v}</span>}</td>;
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-ink-2">
              <span className="font-semibold text-ink">Not enough yet.</span> This needs a month with at least {ANALYTICS.minCohort} new customers, and one full month after it.
            </p>
          )}
          <Basis>Counted from completed {lane === "rides" ? "rides" : "orders"}. The month we are in is left out until it ends.</Basis>
        </Card>

        <Card className="xl:col-span-2">
          <Heading title="Our share, next two weeks">The likely range, not a promise.</Heading>
          {a.share && forecast.ready ? (
            <>
              <p className="font-display font-extrabold text-[40px] leading-none text-ink tabular-nums tracking-[-0.04em]">{money(a.share.middle)}</p>
              <div className="relative h-4 rounded-pill bg-brand/20 mt-6" aria-hidden>
                <span className="absolute -inset-y-1.5 w-1.5 -translate-x-1/2 rounded-pill bg-brand ring-2 ring-canvas" style={{ left: `${share(a.share.middle - a.share.low, a.share.high - a.share.low || 1)}%` }} />
              </div>
              <p className="flex justify-between text-sm font-medium text-ink-2 mt-3 tabular-nums"><span>{money(a.share.low)}</span><span>{money(a.share.high)}</span></p>
              <Basis>
                <b className="text-ink">A simulation:</b> the forecast replayed 10 000 times with the misses it made before and what a request brought us in past weeks. Eight in ten land inside the bar. Of every R{REVENUE_SPLIT.feePoints}, R{REVENUE_SPLIT.runningCostPoints} is set aside for running costs.
              </Basis>
            </>
          ) : (
            <p className="text-sm text-ink-2">This is worked out from the forecast, so it appears when the forecast does.</p>
          )}
        </Card>
      </div>

      {waiting.length > 0 ? (
        <Card>
          <Heading title="Still waiting for data">Nothing here is shown before it can be trusted.</Heading>
          <ul className="grid gap-x-8 gap-y-6 md:grid-cols-2">
            {waiting.map((w) => (
              <li key={w.what}>
                <p className="text-ink font-semibold">{w.what}</p>
                <p className="text-sm text-muted mt-0.5 tabular-nums">{w.have} of {w.need} {w.unit}</p>
                <div className="bar-track h-2 rounded-pill mt-2 overflow-hidden" aria-hidden><div className="bar-progress h-full rounded-pill" style={{ width: `${Math.min(100, share(w.have, w.need))}%` }} /></div>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <p className="text-sm text-muted">
        Pharmacy orders, shopping lists and event trips are not counted here. The older trip report, read from BigQuery, is <Link href="/dashboard/analytics/warehouse" className="underline underline-offset-2 text-ink">on its own page</Link>.
      </p>
    </div>
  );
}
