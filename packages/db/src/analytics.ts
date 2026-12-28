import type { PrismaClient } from "./generated/prisma/index";
import { forecastDemand, projectShare, addDays, type DailyCount, type Forecast, type ForecastNotReady } from "./forecast";
import { SA_OFFSET_MS } from "./membership";
import { MIN_SHOWN_COUNT, UNANSWERED_AFTER_MINUTES } from "./owner";
import { REAL_PEOPLE, REVIEW_PREFIX } from "./review";

/**
 * The owner's analytics page (the owner's approved sample, 28 December 2026): when and where people
 * ask, when nobody answers, why, whether they come back, and what the next two weeks may bring.
 *
 * Real numbers only. Every figure is a count of rows read on this request, and a part without
 * enough data says how much it has and how much it needs, never a guess. The forecast is the one
 * model (`./forecast`). Groups under `MIN_SHOWN_COUNT` are not shown, places are the nearest known
 * landmark and never an address, and errands are left out: a pharmacy order is health information,
 * and the privacy policy says we never use it for statistics.
 *
 * The counting is pure and unit-tested; the reads run as `ride_portal`.
 */

export type AnalyticsLane = "rides" | "deliveries";
export const ANALYTICS_LANES: readonly AnalyticsLane[] = ["rides", "deliveries"];

export const ANALYTICS = {
  windowWeeks: 8,
  /** Fewer requests than this in the window, and patterns by hour, area or reason are not shown. */
  minRequests: 50,
  /** Fewer requests than this in the window before, and no change is shown. */
  minToCompare: 20,
  /** What one driver or rider can do in a six-hour shift; the "what to do" rule divides by it. */
  jobsPerShift: 6,
  /** A month's new customers are followed once there are this many. */
  minCohort: 10,
  /** Days of online times before they are set beside the requests. */
  minOnlineDays: 14,
  /** A landmark names an area within this distance. */
  areaKm: 2.5,
} as const;

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const WEEK_MS = 7 * DAY_MS;

/** Why a request did or did not become a trip. OPEN is still under way. */
export type Outcome = "DONE" | "NOBODY" | "CUSTOMER" | "MEMBER" | "STORE" | "TEAM" | "OPEN";

export interface Demand {
  id: string;
  at: Date;
  lat: number;
  lng: number;
  outcome: Outcome;
}

const overdue = (since: Date, minutes: number, now: Date) => now.getTime() - since.getTime() > minutes * 60_000;

export function rideOutcome(r: { status: string; createdAt: Date; acceptedAt: Date | null; cancelledBy: string | null }, now: Date): Outcome {
  if (r.status === "COMPLETED") return "DONE";
  if (r.status === "CANCELLED") {
    // The rule the Owner dashboard uses: cancelled before anyone accepted is a request nobody answered.
    if (r.acceptedAt === null) return "NOBODY";
    return r.cancelledBy === "CUSTOMER" ? "CUSTOMER" : r.cancelledBy === "DRIVER" ? "MEMBER" : "TEAM";
  }
  return r.status === "REQUESTED" && overdue(r.createdAt, UNANSWERED_AFTER_MINUTES.RIDE, now) ? "NOBODY" : "OPEN";
}

/** A rider can take an order only once the store has accepted it, so the wait counts from then. */
export function orderOutcome(
  o: { status: string; createdAt: Date; confirmedAt: Date | null; cancelledAt: Date | null; cancelledBy: string | null; assignedAt: Date | null },
  now: Date
): Outcome {
  if (o.status === "DELIVERED") return "DONE";
  const until = o.status === "CANCELLED" ? (o.cancelledAt ?? now) : now;
  if (o.assignedAt === null && o.confirmedAt !== null && overdue(o.confirmedAt, UNANSWERED_AFTER_MINUTES.DELIVERY, until)) return "NOBODY";
  if (o.status === "CANCELLED") return o.cancelledBy === "CUSTOMER" ? "CUSTOMER" : o.cancelledBy === "MERCHANT" ? "STORE" : "TEAM";
  return o.confirmedAt === null && overdue(o.createdAt, UNANSWERED_AFTER_MINUTES.DELIVERY, now) ? "STORE" : "OPEN";
}

// ─── When ─────────────────────────────────────────────────────

/** Weekday from Monday (0) and hour, in South Africa. */
export function saSlot(at: Date): { weekday: number; hour: number } {
  const sa = new Date(at.getTime() + SA_OFFSET_MS);
  return { weekday: (sa.getUTCDay() + 6) % 7, hour: sa.getUTCHours() };
}

export interface HourCell {
  requests: number;
  unanswered: number;
}

/** Seven weekdays from Monday, each with 24 hours. */
export function hourGrid(demand: Demand[]): HourCell[][] {
  const grid = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => ({ requests: 0, unanswered: 0 })));
  for (const d of demand) {
    const { weekday, hour } = saSlot(d.at);
    const cell = grid[weekday]![hour]!;
    cell.requests += 1;
    if (d.outcome === "NOBODY") cell.unanswered += 1;
  }
  return grid;
}

export const TIMES = [
  { key: "WEEKDAY", label: "Weekday daytime", many: "Weekdays in the daytime" },
  { key: "WEEKDAY_EVENING", label: "Mon to Thu evening", many: "Monday to Thursday evenings" },
  { key: "FRIDAY_EVENING", label: "Fri evening", many: "Friday evenings" },
  { key: "SATURDAY", label: "Sat daytime", many: "Saturdays in the daytime" },
  { key: "SATURDAY_EVENING", label: "Sat evening", many: "Saturday evenings" },
  { key: "SUNDAY", label: "Sunday", many: "Sundays" },
  { key: "NIGHT", label: "Night", many: "Nights" },
] as const;
export type TimeKey = (typeof TIMES)[number]["key"];

/** Every request falls in exactly one. Evening is 17:00 to 23:00. */
export function timeOf(at: Date): TimeKey {
  const { weekday, hour } = saSlot(at);
  if (hour >= 23 || hour < 5) return "NIGHT";
  if (weekday === 6) return "SUNDAY";
  if (weekday === 5) return hour >= 17 ? "SATURDAY_EVENING" : "SATURDAY";
  if (hour < 17) return "WEEKDAY";
  return weekday === 4 ? "FRIDAY_EVENING" : "WEEKDAY_EVENING";
}

/** The time of the week that loses the most requests, or null when none loses enough to name. */
export function worstTime(demand: Demand[]): { key: TimeKey; requests: number; unanswered: number } | null {
  const counts = new Map<TimeKey, HourCell>();
  for (const d of demand) {
    const c = counts.get(timeOf(d.at)) ?? { requests: 0, unanswered: 0 };
    c.requests += 1;
    if (d.outcome === "NOBODY") c.unanswered += 1;
    counts.set(timeOf(d.at), c);
  }
  const [worst] = [...counts].sort((a, b) => b[1].unanswered - a[1].unanswered);
  return worst && worst[1].unanswered >= MIN_SHOWN_COUNT ? { key: worst[0], ...worst[1] } : null;
}

export const SHIFTS = [
  { label: "05:00 to 11:00", from: 5 },
  { label: "11:00 to 17:00", from: 11 },
  { label: "17:00 to 23:00", from: 17 },
] as const;

export interface ShiftAdvice {
  weekday: number;
  shift: string;
  lostPerWeek: number;
  /** `lostPerWeek` over what one person can do in a shift, rounded up. */
  more: number;
}

/** Where more people on the road would help most: shifts that lose at least one request a week. */
export function shiftAdvice(grid: HourCell[][], weeks: number, top = 3): ShiftAdvice[] {
  const rows: ShiftAdvice[] = [];
  grid.forEach((hours, weekday) => {
    for (const s of SHIFTS) {
      const lost = hours.slice(s.from, s.from + 6).reduce((n, c) => n + c.unanswered, 0) / Math.max(1, weeks);
      if (lost >= 1) rows.push({ weekday, shift: s.label, lostPerWeek: lost, more: Math.ceil(lost / ANALYTICS.jobsPerShift) });
    }
  });
  return rows.sort((a, b) => b.lostPerWeek - a.lostPerWeek).slice(0, top);
}

// ─── Where ────────────────────────────────────────────────────

export interface Place {
  name: string;
  lat: number;
  lng: number;
}

const kmBetween = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
  const x = (b.lng - a.lng) * Math.cos(((a.lat + b.lat) / 2) * (Math.PI / 180));
  return Math.hypot(x, b.lat - a.lat) * 111.32;
};

/** The nearest known landmark, or null when none is near enough to name the area. */
export function areaOf(point: { lat: number; lng: number }, places: Place[]): string | null {
  let best: { name: string; km: number } | null = null;
  for (const p of places) {
    const km = kmBetween(point, p);
    if (km <= ANALYTICS.areaKm && (!best || km < best.km)) best = { name: p.name, km };
  }
  return best?.name ?? null;
}

export interface AreaRow {
  /** Null: requests with no known landmark near. */
  area: string | null;
  requests: number;
  unanswered: number;
  times: Record<TimeKey, HourCell>;
}

/** Per area and time of the week, the areas that lose the most first. Areas under the floor are left out. */
export function areaTable(demand: Demand[], places: Place[], top = 8): AreaRow[] {
  const rows = new Map<string | null, AreaRow>();
  for (const d of demand) {
    const area = areaOf(d, places);
    const row = rows.get(area) ?? {
      area,
      requests: 0,
      unanswered: 0,
      times: Object.fromEntries(TIMES.map((t) => [t.key, { requests: 0, unanswered: 0 }])) as Record<TimeKey, HourCell>,
    };
    for (const c of [row, row.times[timeOf(d.at)]]) {
      c.requests += 1;
      if (d.outcome === "NOBODY") c.unanswered += 1;
    }
    rows.set(area, row);
  }
  return [...rows.values()]
    .filter((r) => r.requests >= MIN_SHOWN_COUNT)
    .sort((a, b) => b.unanswered - a.unanswered || b.requests - a.requests)
    .slice(0, top);
}

// ─── Why, and who comes back ──────────────────────────────────

/** Requests that did not become trips, by reason, most first. */
export function reasons(demand: Demand[]): { outcome: Exclude<Outcome, "DONE" | "OPEN">; count: number }[] {
  const counts = new Map<Exclude<Outcome, "DONE" | "OPEN">, number>();
  for (const { outcome } of demand) if (outcome !== "DONE" && outcome !== "OPEN") counts.set(outcome, (counts.get(outcome) ?? 0) + 1);
  return [...counts].map(([outcome, count]) => ({ outcome, count })).sort((a, b) => b.count - a.count);
}

export interface Cohort {
  /** The month of their first trip, "YYYY-MM". */
  month: string;
  people: number;
  /** Out of 100, how many came back 1, 2, … months later; null while under the floor. The present month is not over, so it is left out. */
  back: number[] | null;
}

/** `rows`: per first month and later month, how many people completed a trip in it. */
export function cohorts(rows: { first: string; month: string; people: number }[], thisMonth: string, keep = 6): Cohort[] {
  const index = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5)) - 1;
  const firsts = [...new Set(rows.map((r) => r.first))].filter((m) => m < thisMonth).sort().slice(-keep);
  return firsts.map((month) => {
    const people = rows.find((r) => r.first === month && r.month === month)?.people ?? 0;
    const later = index(thisMonth) - index(month) - 1;
    const back = Array.from({ length: later }, (_, i) => {
      const found = rows.find((r) => r.first === month && index(r.month) === index(month) + i + 1);
      return people ? Math.round(((found?.people ?? 0) / people) * 100) : 0;
    });
    return { month, people, back: people >= ANALYTICS.minCohort ? back : null };
  });
}

// ─── Who was on the road ──────────────────────────────────────

export interface Span {
  userId: string;
  from: Date;
  to: Date;
}

/**
 * The average number of people on the road in each hour of the week. `spans` may overlap: a person
 * who is online and on a job is one person. Only whole hours in [from, to) are averaged over.
 */
export function onRoadGrid(spans: Span[], from: Date, to: Date): number[][] {
  const grid = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => ({ people: 0, hours: 0 })));
  const start = Math.ceil(from.getTime() / HOUR_MS) * HOUR_MS;
  const end = Math.floor(to.getTime() / HOUR_MS) * HOUR_MS;
  const cellAt = (t: number) => {
    const { weekday, hour } = saSlot(new Date(t));
    return grid[weekday]![hour]!;
  };
  for (let t = start; t < end; t += HOUR_MS) cellAt(t).hours += 1;

  const byPerson = new Map<string, [number, number][]>();
  for (const s of spans) {
    const a = Math.max(start, s.from.getTime());
    const b = Math.min(end, s.to.getTime());
    if (b > a) byPerson.set(s.userId, [...(byPerson.get(s.userId) ?? []), [a, b]]);
  }
  for (const list of byPerson.values()) {
    list.sort((x, y) => x[0] - y[0]);
    let reached = 0;
    for (const [a, b] of list) {
      let t = Math.max(a, reached);
      while (t < b) {
        const next = Math.min(b, (Math.floor(t / HOUR_MS) + 1) * HOUR_MS);
        cellAt(t).people += (next - t) / HOUR_MS;
        t = next;
      }
      reached = Math.max(reached, b);
    }
  }
  return grid.map((day) => day.map((c) => (c.hours ? c.people / c.hours : 0)));
}

// ─── Reads ────────────────────────────────────────────────────

type Db = Pick<
  PrismaClient,
  "ride" | "order" | "delivery" | "ledgerEntry" | "complex" | "venue" | "pickupPoint" | "onlinePeriod" | "membership" | "$queryRaw"
>;

async function demandBetween(db: Db, lane: AnalyticsLane, from: Date, to: Date): Promise<Demand[]> {
  const createdAt = { gte: from, lt: to };
  if (lane === "rides") {
    const rows = await db.ride.findMany({
      where: { createdAt, customer: REAL_PEOPLE },
      select: { id: true, createdAt: true, pickupLat: true, pickupLng: true, status: true, acceptedAt: true, cancelledBy: true },
    });
    return rows.map((r) => ({ id: r.id, at: r.createdAt, lat: r.pickupLat, lng: r.pickupLng, outcome: rideOutcome(r, to) }));
  }
  const rows = await db.order.findMany({
    where: { createdAt, customer: REAL_PEOPLE, errandId: null },
    select: {
      createdAt: true, deliveryLat: true, deliveryLng: true, status: true, confirmedAt: true, cancelledAt: true, cancelledBy: true,
      id: true, delivery: { select: { id: true, assignedAt: true } },
    },
  });
  return rows.map((o) => ({
    // Fees are written against the delivery, not the order.
    id: o.delivery?.id ?? o.id,
    at: o.createdAt,
    lat: o.deliveryLat,
    lng: o.deliveryLng,
    outcome: orderOutcome({ ...o, assignedAt: o.delivery?.assignedAt ?? null }, to),
  }));
}

/** Requests a South African day, without gaps, from the first full day to yesterday; a year at most. */
async function dailyCounts(db: Db, lane: AnalyticsLane, today: string): Promise<DailyCount[]> {
  const since = new Date(Date.parse(`${addDays(today, -364)}T00:00:00Z`) - SA_OFFSET_MS);
  const until = new Date(Date.parse(`${today}T00:00:00Z`) - SA_OFFSET_MS);
  const real = `${REVIEW_PREFIX}%`;
  const rows =
    lane === "rides"
      ? await db.$queryRaw<{ day: string; count: number }[]>`
          SELECT to_char(r."createdAt" + interval '2 hours', 'YYYY-MM-DD') AS day, count(*)::int AS count
          FROM ride."Ride" r JOIN ride."User" u ON u.id = r."customerId"
          WHERE r."createdAt" >= ${since} AND r."createdAt" < ${until} AND u.phone NOT LIKE ${real} GROUP BY 1 ORDER BY 1`
      : await db.$queryRaw<{ day: string; count: number }[]>`
          SELECT to_char(o."createdAt" + interval '2 hours', 'YYYY-MM-DD') AS day, count(*)::int AS count
          FROM ride."Order" o JOIN ride."User" u ON u.id = o."customerId"
          WHERE o."createdAt" >= ${since} AND o."createdAt" < ${until} AND o."errandId" IS NULL AND u.phone NOT LIKE ${real} GROUP BY 1 ORDER BY 1`;
  const first = rows[0]?.day;
  if (!first) return [];
  const counts = new Map(rows.map((r) => [r.day, r.count]));
  const days: DailyCount[] = [];
  // The first day began before the first request did, so it is not a full day.
  for (let day = addDays(first, 1); day < today; day = addDays(day, 1)) days.push({ day, count: counts.get(day) ?? 0 });
  return days;
}

async function cohortRows(db: Db, lane: AnalyticsLane): Promise<{ first: string; month: string; people: number }[]> {
  const real = `${REVIEW_PREFIX}%`;
  return lane === "rides"
    ? db.$queryRaw`
        WITH trips AS (
          SELECT r."customerId" AS who, to_char(r."completedAt" + interval '2 hours', 'YYYY-MM') AS month
          FROM ride."Ride" r JOIN ride."User" u ON u.id = r."customerId"
          WHERE r.status = 'COMPLETED' AND r."completedAt" IS NOT NULL AND u.phone NOT LIKE ${real} GROUP BY 1, 2
        ), firsts AS (SELECT who, min(month) AS first FROM trips GROUP BY 1)
        SELECT f.first, t.month, count(*)::int AS people FROM trips t JOIN firsts f USING (who) GROUP BY 1, 2`
    : db.$queryRaw`
        WITH trips AS (
          SELECT o."customerId" AS who, to_char(o."deliveredAt" + interval '2 hours', 'YYYY-MM') AS month
          FROM ride."Order" o JOIN ride."User" u ON u.id = o."customerId"
          WHERE o.status = 'DELIVERED' AND o."deliveredAt" IS NOT NULL AND o."errandId" IS NULL AND u.phone NOT LIKE ${real} GROUP BY 1, 2
        ), firsts AS (SELECT who, min(month) AS first FROM trips GROUP BY 1)
        SELECT f.first, t.month, count(*)::int AS people FROM trips t JOIN firsts f USING (who) GROUP BY 1, 2`;
}

/** Known landmarks, by name only: complexes, venues and event pickup points. */
async function landmarks(db: Db): Promise<Place[]> {
  const select = { name: true, lat: true, lng: true } as const;
  const where = { isActive: true };
  return [...(await db.complex.findMany({ where, select })), ...(await db.venue.findMany({ where, select })), ...(await db.pickupPoint.findMany({ where, select }))];
}

export type OnRoad = { ready: true; grid: number[][] } | { ready: false; days: number };

/** People on the road, from their online times and the jobs they were on (a driver who navigates in another app goes quiet). */
async function onRoad(db: Db, lane: AnalyticsLane, from: Date, now: Date): Promise<OnRoad> {
  const kind = lane === "rides" ? "DRIVER" : "RIDER";
  const first = await db.onlinePeriod.findFirst({ where: { kind }, orderBy: { startedAt: "asc" }, select: { startedAt: true } });
  const since = first ? new Date(Math.max(from.getTime(), first.startedAt.getTime())) : now;
  const days = Math.max(0, Math.floor((now.getTime() - since.getTime()) / DAY_MS));
  if (days < ANALYTICS.minOnlineDays) return { ready: false, days };

  const periods = await db.onlinePeriod.findMany({ where: { kind, lastSeenAt: { gte: since } }, select: { userId: true, startedAt: true, lastSeenAt: true, endedAt: true } });
  const spans: Span[] = periods.map((p) => ({ userId: p.userId, from: p.startedAt, to: p.endedAt ?? p.lastSeenAt }));
  if (lane === "rides") {
    const jobs = await db.ride.findMany({
      where: { completedAt: { gte: since, lt: now }, acceptedAt: { not: null }, driverId: { not: null }, customer: REAL_PEOPLE },
      select: { acceptedAt: true, completedAt: true, driver: { select: { userId: true } } },
    });
    for (const j of jobs) if (j.driver && j.acceptedAt && j.completedAt) spans.push({ userId: j.driver.userId, from: j.acceptedAt, to: j.completedAt });
  } else {
    const jobs = await db.delivery.findMany({
      where: { deliveredAt: { gte: since, lt: now }, assignedAt: { not: null }, riderId: { not: null } },
      select: { assignedAt: true, deliveredAt: true, rider: { select: { userId: true } } },
    });
    for (const j of jobs) if (j.rider && j.assignedAt && j.deliveredAt) spans.push({ userId: j.rider.userId, from: j.assignedAt, to: j.deliveredAt });
  }
  return { ready: true, grid: onRoadGrid(spans, since, now) };
}

export interface LaneFigures {
  requests: number;
  unanswered: number;
  done: number;
  ourShare: number;
}

export interface OwnerAnalytics {
  lane: AnalyticsLane;
  from: Date;
  to: Date;
  /** Weeks of the window that have passed since the first request, one at least. */
  weeks: number;
  figures: LaneFigures;
  /** The eight weeks before, or null when they hold too little to compare with. */
  before: LaneFigures | null;
  /** Enough requests to show patterns by hour, area and reason. */
  enough: boolean;
  worst: ReturnType<typeof worstTime>;
  grid: HourCell[][];
  onRoad: OnRoad;
  advice: ShiftAdvice[];
  areas: AreaRow[];
  reasons: ReturnType<typeof reasons>;
  cohorts: Cohort[];
  /** The last four weeks, for the forecast's chart. */
  recent: DailyCount[];
  forecast: Forecast | ForecastNotReady;
  share: { low: number; middle: number; high: number } | null;
}

/** The fee each finished job wrote to the ledger, by the job's id. */
async function feesOf(db: Db, lane: AnalyticsLane, demand: Demand[]): Promise<Map<string, number>> {
  const ids = demand.filter((d) => d.outcome === "DONE").map((d) => d.id);
  if (ids.length === 0) return new Map();
  const rows = await db.ledgerEntry.findMany({
    where: { kind: "FEE_DUE", sourceType: lane === "rides" ? "RIDE" : "DELIVERY", sourceId: { in: ids } },
    select: { sourceId: true, amount: true },
  });
  return new Map(rows.flatMap((r) => (r.sourceId ? [[r.sourceId, Number(r.amount)] as const] : [])));
}

function figuresOf(demand: Demand[], fees: Map<string, number>): LaneFigures {
  const share = demand.reduce((s, d) => s + (fees.get(d.id) ?? 0), 0);
  return {
    requests: demand.length,
    unanswered: demand.filter((d) => d.outcome === "NOBODY").length,
    done: demand.filter((d) => d.outcome === "DONE").length,
    ourShare: Math.round(share * 100) / 100,
  };
}

/** What a request brought us in each past week that had any: fares, cancellations and all. */
export function sharePerRequest(demand: Demand[], fees: Map<string, number>, to: Date): number[] {
  const weeks = new Map<number, { requests: number; share: number }>();
  for (const d of demand) {
    const w = Math.floor((to.getTime() - d.at.getTime()) / WEEK_MS);
    const t = weeks.get(w) ?? { requests: 0, share: 0 };
    t.requests += 1;
    t.share += fees.get(d.id) ?? 0;
    weeks.set(w, t);
  }
  return [...weeks.values()].map((t) => t.share / t.requests);
}

export async function ownerAnalytics(db: Db, lane: AnalyticsLane, now: Date = new Date()): Promise<OwnerAnalytics> {
  const window = ANALYTICS.windowWeeks * WEEK_MS;
  const from = new Date(now.getTime() - window);
  const today = new Date(now.getTime() + SA_OFFSET_MS).toISOString().slice(0, 10);

  const demand = await demandBetween(db, lane, from, now);
  const earlier = await demandBetween(db, lane, new Date(from.getTime() - window), from);
  const fees = await feesOf(db, lane, demand);
  const history = await dailyCounts(db, lane, today);
  const forecast = forecastDemand(history);

  const firstAt = demand.reduce((t, d) => Math.min(t, d.at.getTime()), now.getTime());
  const weeks = earlier.length > 0 ? ANALYTICS.windowWeeks : Math.max(1, (now.getTime() - firstAt) / WEEK_MS);
  const enough = demand.length >= ANALYTICS.minRequests;
  const grid = hourGrid(demand);
  return {
    lane,
    from,
    to: now,
    weeks,
    figures: figuresOf(demand, fees),
    before: earlier.length >= ANALYTICS.minToCompare ? figuresOf(earlier, await feesOf(db, lane, earlier)) : null,
    enough,
    worst: enough ? worstTime(demand) : null,
    grid,
    onRoad: await onRoad(db, lane, from, now),
    advice: enough ? shiftAdvice(grid, weeks) : [],
    areas: enough ? areaTable(demand, await landmarks(db)) : [],
    reasons: enough ? reasons(demand) : [],
    cohorts: cohorts(await cohortRows(db, lane), today.slice(0, 7)),
    recent: history.slice(-28),
    forecast,
    share: forecast.ready ? projectShare(forecast, sharePerRequest(demand, fees, now)) : null,
  };
}
