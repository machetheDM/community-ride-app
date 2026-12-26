import type { PrismaClient } from "./generated/prisma/index";
import { OWES_FEES } from "./members";
import { REAL_PEOPLE } from "./review";
import { OWED_LIMIT_RANDS, owedBalance } from "./trips";
import {
  SA_OFFSET_MS,
  addMonths,
  adminFeeOutstanding,
  freeMonthsUsed,
  joiningFeeOutstanding,
  monthKey,
  monthRange,
  planFor,
  scheduleInForce,
} from "./membership";

/**
 * The owner's dashboard and insights (backlog R6, ADR 0015), read from the
 * database on every load. Every figure is a count or a sum of rows; nothing is
 * estimated, sampled or modelled. The insights are rules, and each says which
 * (`basis`), so none is mistaken for a model (PRACTICES ML-6).
 *
 * The aggregation is pure and unit-tested; the reads run as `ride_portal`.
 */

export type Period = "day" | "week" | "month";
/** The dashboard's sections (the owner's decision, 19 December 2026): everyday rides by day and night, event trips, deliveries. */
export type Section = "RIDE_DAY" | "RIDE_NIGHT" | "RIDE_UNTIMED" | "GROUP_TRIP" | "DELIVERY" | "ERRAND_SHOPPING" | "ERRAND_PHARMACY";
export const SECTIONS: readonly Section[] = ["RIDE_DAY", "RIDE_NIGHT", "RIDE_UNTIMED", "GROUP_TRIP", "DELIVERY", "ERRAND_SHOPPING", "ERRAND_PHARMACY"];
export const PERIODS: readonly Period[] = ["day", "week", "month"];
/** Each is also the `sourceType` of the FEE_DUE row its jobs write. An errand's delivery is a DELIVERY of its own. */
export type Lane = "RIDE" | "GROUP_TRIP" | "DELIVERY" | "ERRAND";

/** A dashboard row: below this many, an area or an hour is not shown (the "Popular now" floor). */
export const MIN_SHOWN_COUNT = 3;
/** Shown as near the limit from this share of it. */
export const NEAR_LIMIT_SHARE = 0.8;
/** A ride or delivery waiting longer than this with nobody taking it counts as unanswered. */
export const UNANSWERED_AFTER_MINUTES = { RIDE: 15, DELIVERY: 30 } as const;
/** The activity-drop rule: at least this many jobs in the earlier 28 days, and at most half as many since. */
export const ACTIVITY_DROP = { windowDays: 28, minEarlierJobs: 4, ratio: 0.5, basis: "activity-drop-v1" } as const;
/** The churn model is PLANNED: not trained below this many members with this many weeks of work. */
export const CHURN_MODEL_THRESHOLD = { members: 100, weeks: 12 } as const;

/**
 * How our 30% is split (the owner's decision, 19 December 2026; backlog "Revenue decisions"):
 * operators keep 70%; of our 30 points, 5 are set aside for running costs (cloud, SMS, maps,
 * domain) and 25 are profit. A view over the FEE_DUE and FEE_PAID events, never a ledger
 * kind of its own: the reserve is our fee × 5 / 30.
 */
export const REVENUE_SPLIT = { feePoints: 30, runningCostPoints: 5 } as const;

/**
 * Night, for splitting everyday rides on this dashboard only: from 19:30 (the owner's words in
 * backlog R7) to 06:00, South African time, by when the ride started. When the night rate ends
 * is the owner's open question 13 (R7 is PLANNED); this view sets no price.
 */
export const NIGHT_MINUTES = { from: 19 * 60 + 30, to: 6 * 60 } as const;

const DAY_MS = 24 * 60 * 60_000;

const round2 = (n: number) => Math.round(n * 100) / 100;

/** When a South African day, week (from Monday) or month began, as an instant. */
export function periodStart(period: Period, now: Date): Date {
  const sa = new Date(now.getTime() + SA_OFFSET_MS);
  const midnight = Date.UTC(sa.getUTCFullYear(), sa.getUTCMonth(), sa.getUTCDate()) - SA_OFFSET_MS;
  if (period === "day") return new Date(midnight);
  if (period === "week") {
    const daysSinceMonday = (sa.getUTCDay() + 6) % 7;
    return new Date(midnight - daysSinceMonday * DAY_MS);
  }
  return monthRange(monthKey(now)).start;
}

/** The hour of the day, 0 to 23, in South Africa. */
export function saHour(at: Date): number {
  return new Date(at.getTime() + SA_OFFSET_MS).getUTCHours();
}

// ─── Jobs and money ───────────────────────────────────────────

export interface Job {
  id: string;
  lane: Lane;
  memberUserId: string;
  /** What the customers paid the member: the base our fee is taken from. */
  gross: number;
  completedAt: Date;
  /** When a ride started (IN_PROGRESS); null when it was never recorded. Rides only. */
  startedAt?: Date | null;
  /** Errands only: an Errand Agent's list or a pharmacy order. */
  errandKind?: "SHOPPER" | "PHARMACY";
}

/** Our fee split into the running-cost reserve and profit, to the cent; the two always add up to it. */
export function revenueSplit(ourFees: number): { reserve: number; profit: number } {
  const reserve = round2((ourFees * REVENUE_SPLIT.runningCostPoints) / REVENUE_SPLIT.feePoints);
  return { reserve, profit: round2(ourFees - reserve) };
}

/** The dashboard section a job belongs to. A ride with no start time is shown apart, not guessed. */
export function sectionOf(job: Pick<Job, "lane" | "startedAt" | "errandKind">): Section {
  if (job.lane === "ERRAND") return job.errandKind === "PHARMACY" ? "ERRAND_PHARMACY" : "ERRAND_SHOPPING";
  if (job.lane !== "RIDE") return job.lane;
  if (!job.startedAt) return "RIDE_UNTIMED";
  const sa = new Date(job.startedAt.getTime() + SA_OFFSET_MS);
  const minute = sa.getUTCHours() * 60 + sa.getUTCMinutes();
  return minute >= NIGHT_MINUTES.from || minute < NIGHT_MINUTES.to ? "RIDE_NIGHT" : "RIDE_DAY";
}

/** A ride's gross: the fare after any group discount, to the cent, as fare.ts `amountDue` works it. */
export function rideGross(fare: number, discountPercent: number): number {
  const pct = Math.min(100, Math.max(0, Number.isFinite(discountPercent) ? discountPercent : 0));
  const safe = Number.isFinite(fare) && fare > 0 ? fare : 0;
  return round2(safe - round2((safe * pct) / 100));
}

export interface LaneTotals {
  jobs: number;
  gross: number;
  ourFees: number;
  toMembers: number;
}

export interface MemberTotals extends LaneTotals {
  userId: string;
}

/**
 * Per lane and per member: jobs, what was paid, our fee (the FEE_DUE row each
 * job wrote, keyed by its id) and what went to the member.
 */
export function summariseJobs(
  jobs: Job[],
  feeBySource: Map<string, number>
): { lanes: Record<Lane, LaneTotals>; sections: Record<Section, LaneTotals>; members: Map<string, MemberTotals>; total: LaneTotals } {
  const blank = (): LaneTotals => ({ jobs: 0, gross: 0, ourFees: 0, toMembers: 0 });
  const lanes: Record<Lane, LaneTotals> = { RIDE: blank(), GROUP_TRIP: blank(), DELIVERY: blank(), ERRAND: blank() };
  const sections = Object.fromEntries(SECTIONS.map((s) => [s, blank()])) as Record<Section, LaneTotals>;
  const members = new Map<string, MemberTotals>();
  const total = blank();
  for (const job of jobs) {
    const fee = feeBySource.get(`${job.lane}:${job.id}`) ?? 0;
    const member = members.get(job.memberUserId) ?? { userId: job.memberUserId, ...blank() };
    for (const t of [lanes[job.lane], sections[sectionOf(job)], member, total]) {
      t.jobs += 1;
      t.gross = round2(t.gross + job.gross);
      t.ourFees = round2(t.ourFees + fee);
      t.toMembers = round2(t.toMembers + job.gross - fee);
    }
    members.set(job.memberUserId, member);
  }
  return { lanes, sections, members, total };
}

// ─── Insights (rules) ─────────────────────────────────────────

export interface Counted<T> {
  key: T;
  count: number;
}

/** Counts by South African hour, busiest first, hours under the floor left out. */
export function busiestHours(times: Date[], minCount = MIN_SHOWN_COUNT): Counted<number>[] {
  const counts = new Map<number, number>();
  for (const t of times) counts.set(saHour(t), (counts.get(saHour(t)) ?? 0) + 1);
  return [...counts.entries()]
    .filter(([, count]) => count >= minCount)
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count || a.key - b.key);
}

/**
 * Counts by a square of about 1 km (two decimals of a degree), busiest first.
 * The square, never an address: a pickup is often someone's home. Squares under
 * the floor are left out, so one household's trips never show as an "area".
 */
export function busiestAreas(points: { lat: number; lng: number }[], minCount = MIN_SHOWN_COUNT): Counted<string>[] {
  const counts = new Map<string, number>();
  for (const p of points) {
    if (!Number.isFinite(p.lat) || !Number.isFinite(p.lng)) continue;
    const key = `${p.lat.toFixed(2)}, ${p.lng.toFixed(2)}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()]
    .filter(([, count]) => count >= minCount)
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}

export interface ActivityDrop {
  userId: string;
  earlier: number;
  recent: number;
}

/** Members whose completed jobs fell by half or more between two 28-day windows (`activity-drop-v1`). */
export function activityDrops(jobs: { memberUserId: string; completedAt: Date }[], now: Date): ActivityDrop[] {
  const window = ACTIVITY_DROP.windowDays * DAY_MS;
  const recentFrom = now.getTime() - window;
  const earlierFrom = recentFrom - window;
  const counts = new Map<string, { earlier: number; recent: number }>();
  for (const j of jobs) {
    const t = j.completedAt.getTime();
    if (t < earlierFrom || t >= now.getTime()) continue;
    const c = counts.get(j.memberUserId) ?? { earlier: 0, recent: 0 };
    if (t >= recentFrom) c.recent += 1;
    else c.earlier += 1;
    counts.set(j.memberUserId, c);
  }
  return [...counts.entries()]
    .filter(([, c]) => c.earlier >= ACTIVITY_DROP.minEarlierJobs && c.recent <= c.earlier * ACTIVITY_DROP.ratio)
    .map(([userId, c]) => ({ userId, ...c }))
    .sort((a, b) => b.earlier - b.recent - (a.earlier - a.recent));
}

// ─── Reads ────────────────────────────────────────────────────

type Db = Pick<
  PrismaClient,
  "ride" | "groupTrip" | "delivery" | "ledgerEntry" | "user" | "membership" | "feeSchedule" | "promotion" | "order" | "errand" | "$queryRaw"
>;

/**
 * Completed rides, event trips, deliveries and errands in [from, to). An errand's gross is the
 * shopping or service fee, the base our share is taken from; the goods are the customer's and
 * the payee's, and never counted as earnings (ADR 0017).
 */
export async function jobsBetween(db: Db, from: Date, to: Date): Promise<Job[]> {
  const rides = await db.ride.findMany({
    where: { status: "COMPLETED", completedAt: { gte: from, lt: to }, driverId: { not: null }, customer: REAL_PEOPLE },
    select: { id: true, fareEstimate: true, groupDiscountPercent: true, startedAt: true, completedAt: true, driver: { select: { userId: true } } },
  });
  const trips = await db.groupTrip.findMany({
    where: { status: "COMPLETED", completedAt: { gte: from, lt: to }, driverId: { not: null } },
    select: {
      id: true,
      completedAt: true,
      driver: { select: { userId: true } },
      requests: { where: { status: "COMPLETED" }, select: { seats: true, pricePerSeat: true } },
    },
  });
  const deliveries = await db.delivery.findMany({
    where: { status: "DELIVERED", deliveredAt: { gte: from, lt: to }, riderId: { not: null } },
    select: { id: true, deliveredAt: true, rider: { select: { userId: true } }, order: { select: { deliveryFee: true } } },
  });
  const errands = await db.errand.findMany({
    where: { status: "DELIVERED", deliveredAt: { gte: from, lt: to }, payeeUserId: { not: null } },
    select: { id: true, kind: true, deliveredAt: true, payeeUserId: true, shopperFee: true, serviceFee: true },
  });
  const jobs: Job[] = [];
  for (const e of errands) {
    if (!e.payeeUserId || !e.deliveredAt) continue;
    jobs.push({
      id: e.id,
      lane: "ERRAND",
      errandKind: e.kind,
      memberUserId: e.payeeUserId,
      gross: Number(e.kind === "PHARMACY" ? e.serviceFee : e.shopperFee),
      completedAt: e.deliveredAt,
    });
  }
  for (const r of rides) {
    if (!r.driver || !r.completedAt) continue;
    jobs.push({
      id: r.id,
      lane: "RIDE",
      memberUserId: r.driver.userId,
      gross: rideGross(Number(r.fareEstimate), r.groupDiscountPercent),
      completedAt: r.completedAt,
      startedAt: r.startedAt,
    });
  }
  for (const g of trips) {
    if (!g.driver || !g.completedAt) continue;
    const gross = round2(g.requests.reduce((sum, q) => sum + q.seats * Number(q.pricePerSeat), 0));
    jobs.push({ id: g.id, lane: "GROUP_TRIP", memberUserId: g.driver.userId, gross, completedAt: g.completedAt });
  }
  for (const d of deliveries) {
    if (!d.rider || !d.deliveredAt) continue;
    jobs.push({ id: d.id, lane: "DELIVERY", memberUserId: d.rider.userId, gross: Number(d.order.deliveryFee), completedAt: d.deliveredAt });
  }
  return jobs;
}

/** The FEE_DUE row each job wrote, keyed "<lane>:<job id>". */
async function feesFor(db: Db, jobs: Job[]): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (jobs.length === 0) return map;
  const rows = await db.ledgerEntry.findMany({
    where: { kind: "FEE_DUE", sourceId: { in: jobs.map((j) => j.id) } },
    select: { sourceType: true, sourceId: true, amount: true },
  });
  for (const r of rows) map.set(`${r.sourceType}:${r.sourceId}`, Number(r.amount));
  return map;
}

export interface MemberRow extends LaneTotals {
  userId: string;
  name: string;
  kind: "DRIVER" | "RIDER" | "ERRAND_AGENT" | "PHARMACY";
  approved: boolean;
  online: boolean;
  /** Counts towards the R500 limit: trip fees, administration fees, adjustments, less payments. */
  owed: number;
  joiningOutstanding: number;
  adminOutstanding: number;
  joiningPaid: number;
  adminPaid: number;
  tripFeesPaid: number;
  grandfathered: boolean;
  promotionName: string | null;
  joiningFee: number | null;
  normalJoiningFee: number | null;
  freeAdminMonths: number;
  adminFeeFromMonth: string | null;
  joinedAt: Date | null;
}

export interface FeeTotals {
  collectedInPeriod: number;
  collectedAllTime: number;
  outstanding: number;
}

export interface OwnerDashboard {
  period: Period;
  from: Date;
  to: Date;
  lanes: Record<Lane, LaneTotals>;
  sections: Record<Section, LaneTotals>;
  total: LaneTotals;
  /** Our fee on the period's jobs (FEE_DUE), and trip fees paid to us in the period (FEE_PAID), each split. */
  split: { earned: { reserve: number; profit: number }; collected: { reserve: number; profit: number } };
  members: MemberRow[];
  joiningFees: FeeTotals;
  adminFees: FeeTotals;
  tripFeesCollectedInPeriod: number;
  promotion: { members: number; joiningDiscount: number; freeMonthsUsed: number; adminFeesWaived: number; total: number };
  nearLimit: MemberRow[];
  limit: number;
}

const sumOf = (rows: { amount: unknown }[]) => round2(rows.reduce((s, r) => s + Number(r.amount), 0));

/** Months each member worked (completed any job), "YYYY-MM" in South African time, since `since`. */
export async function activeMonthsByMember(db: Pick<PrismaClient, "$queryRaw">, userIds: string[], since: Date): Promise<Map<string, Set<string>>> {
  const map = new Map<string, Set<string>>();
  if (userIds.length === 0) return map;
  const rows = await db.$queryRaw<{ userId: string; month: string }[]>`
    SELECT DISTINCT x."userId", to_char((x.at AT TIME ZONE 'UTC') AT TIME ZONE 'Africa/Johannesburg', 'YYYY-MM') AS month FROM (
      SELECT d."userId", r."completedAt" AS at FROM ride."Ride" r JOIN ride."Driver" d ON d.id = r."driverId"
        WHERE r.status = 'COMPLETED' AND r."completedAt" >= ${since}
      UNION ALL
      SELECT d."userId", g."completedAt" FROM ride."GroupTrip" g JOIN ride."Driver" d ON d.id = g."driverId"
        WHERE g.status = 'COMPLETED' AND g."completedAt" >= ${since}
      UNION ALL
      SELECT rd."userId", v."deliveredAt" FROM ride."Delivery" v JOIN ride."Rider" rd ON rd.id = v."riderId"
        WHERE v.status = 'DELIVERED' AND v."deliveredAt" >= ${since}
      UNION ALL
      SELECT e."payeeUserId", e."deliveredAt" FROM ride."Errand" e
        WHERE e.kind = 'SHOPPER' AND e.status = 'DELIVERED' AND e."deliveredAt" >= ${since}
    ) x WHERE x."userId" = ANY(${userIds})`;
  for (const r of rows) {
    const set = map.get(r.userId) ?? new Set<string>();
    set.add(r.month);
    map.set(r.userId, set);
  }
  return map;
}

export async function ownerDashboard(db: Db, period: Period, now: Date = new Date()): Promise<OwnerDashboard> {
  const from = periodStart(period, now);
  const jobs = await jobsBetween(db, from, now);
  const fees = await feesFor(db, jobs);
  const summary = summariseJobs(jobs, fees);

  const users = await db.user.findMany({
    where: OWES_FEES,
    orderBy: { name: "asc" },
    take: 500,
    select: {
      id: true,
      name: true,
      role: true,
      driverProfile: { select: { isApproved: true, isOnline: true } },
      riderProfile: { select: { isApproved: true, isOnline: true } },
      shopperProfile: { select: { isApproved: true } },
      merchantProfile: { select: { isApproved: true } },
      ledgerEntries: { select: { kind: true, amount: true, createdAt: true } },
      membership: {
        select: {
          grandfathered: true,
          joiningFee: true,
          normalJoiningFee: true,
          freeAdminMonths: true,
          adminFeeFromMonth: true,
          joinedAt: true,
          promotion: { select: { name: true } },
        },
      },
    },
  });

  const blank: LaneTotals = { jobs: 0, gross: 0, ourFees: 0, toMembers: 0 };
  const inPeriod = (e: { createdAt: Date }) => e.createdAt.getTime() >= from.getTime() && e.createdAt.getTime() < now.getTime();
  const joiningFees: FeeTotals = { collectedInPeriod: 0, collectedAllTime: 0, outstanding: 0 };
  const adminFees: FeeTotals = { collectedInPeriod: 0, collectedAllTime: 0, outstanding: 0 };
  let tripFeesCollectedInPeriod = 0;

  const members: MemberRow[] = users.map((u) => {
    const kind = u.role === "DRIVER" || u.role === "ERRAND_AGENT" ? u.role : u.role === "MERCHANT" ? "PHARMACY" : "RIDER";
    const approved = { DRIVER: u.driverProfile, RIDER: u.riderProfile, ERRAND_AGENT: u.shopperProfile, PHARMACY: u.merchantProfile }[kind];
    // Only drivers and riders go online.
    const online = { DRIVER: u.driverProfile, RIDER: u.riderProfile, ERRAND_AGENT: null, PHARMACY: null }[kind];
    const totals = summary.members.get(u.id) ?? { userId: u.id, ...blank };
    const paid = (kind: string) => u.ledgerEntries.filter((e) => e.kind === kind);
    const joiningPaidRows = paid("JOINING_FEE_PAID");
    const adminPaidRows = paid("ADMIN_FEE_PAID");
    const tripPaidRows = paid("FEE_PAID");
    const row: MemberRow = {
      ...totals,
      userId: u.id,
      name: u.name,
      kind,
      approved: approved?.isApproved ?? false,
      online: online?.isOnline ?? false,
      owed: owedBalance(u.ledgerEntries),
      joiningOutstanding: joiningFeeOutstanding(u.ledgerEntries),
      adminOutstanding: adminFeeOutstanding(u.ledgerEntries),
      joiningPaid: sumOf(joiningPaidRows),
      adminPaid: sumOf(adminPaidRows),
      tripFeesPaid: sumOf(tripPaidRows),
      grandfathered: u.membership?.grandfathered ?? false,
      promotionName: u.membership?.promotion?.name ?? null,
      joiningFee: u.membership ? Number(u.membership.joiningFee) : null,
      normalJoiningFee: u.membership ? Number(u.membership.normalJoiningFee) : null,
      freeAdminMonths: u.membership?.freeAdminMonths ?? 0,
      adminFeeFromMonth: u.membership?.adminFeeFromMonth ?? null,
      joinedAt: u.membership?.joinedAt ?? null,
    };
    joiningFees.collectedInPeriod = round2(joiningFees.collectedInPeriod + sumOf(joiningPaidRows.filter(inPeriod)));
    joiningFees.collectedAllTime = round2(joiningFees.collectedAllTime + row.joiningPaid);
    joiningFees.outstanding = round2(joiningFees.outstanding + Math.max(0, row.joiningOutstanding));
    adminFees.collectedInPeriod = round2(adminFees.collectedInPeriod + sumOf(adminPaidRows.filter(inPeriod)));
    adminFees.collectedAllTime = round2(adminFees.collectedAllTime + row.adminPaid);
    adminFees.outstanding = round2(adminFees.outstanding + Math.max(0, row.adminOutstanding));
    tripFeesCollectedInPeriod = round2(tripFeesCollectedInPeriod + sumOf(tripPaidRows.filter(inPeriod)));
    return row;
  });

  const promotion = await promotionCost(db, now);
  const nearLimit = members.filter((m) => m.owed >= OWED_LIMIT_RANDS * NEAR_LIMIT_SHARE).sort((a, b) => b.owed - a.owed);

  return {
    period,
    from,
    to: now,
    lanes: summary.lanes,
    sections: summary.sections,
    total: summary.total,
    split: { earned: revenueSplit(summary.total.ourFees), collected: revenueSplit(tripFeesCollectedInPeriod) },
    members: members.sort((a, b) => b.jobs - a.jobs || a.name.localeCompare(b.name)),
    joiningFees,
    adminFees,
    tripFeesCollectedInPeriod,
    promotion,
    nearLimit,
    limit: OWED_LIMIT_RANDS,
  };
}

/**
 * What the offers have cost so far: the joining discounts given, and the
 * administration fees not raised for free months in which the member worked
 * (a free month they did not work would not have been billed). Each month is
 * valued at the plan in force on its first day.
 */
export async function promotionCost(db: Db, now: Date): Promise<OwnerDashboard["promotion"]> {
  const rows = await db.membership.findMany({
    where: { promotionId: { not: null } },
    select: { userId: true, kind: true, joinedAt: true, joiningFee: true, normalJoiningFee: true, adminFeeFromMonth: true },
  });
  if (rows.length === 0) return { members: 0, joiningDiscount: 0, freeMonthsUsed: 0, adminFeesWaived: 0, total: 0 };
  const schedules = (await db.feeSchedule.findMany({ select: { plan: true, effectiveFrom: true, adminFeeMonthly: true } })).map((s) => ({
    plan: s.plan,
    effectiveFrom: s.effectiveFrom,
    adminFeeMonthly: Number(s.adminFeeMonthly),
  }));
  const since = new Date(Math.min(...rows.map((r) => r.joinedAt.getTime())));
  const active = await activeMonthsByMember(db, rows.map((r) => r.userId), monthRange(monthKey(since)).start);
  const through = monthKey(now);
  let joiningDiscount = 0;
  let months = 0;
  let waived = 0;
  for (const r of rows) {
    joiningDiscount = round2(joiningDiscount + Math.max(0, Number(r.normalJoiningFee) - Number(r.joiningFee)));
    const used = freeMonthsUsed({ joinMonth: monthKey(r.joinedAt), adminFeeFromMonth: r.adminFeeFromMonth }, active.get(r.userId) ?? new Set(), through);
    months += used.length;
    // Valued at the member's own plan: an Errand Agent's month is R100, not R150.
    const plan = schedules.filter((s) => s.plan === planFor(r.kind));
    for (const m of used) waived = round2(waived + (scheduleInForce(plan, monthRange(m).start)?.adminFeeMonthly ?? 0));
  }
  return { members: rows.length, joiningDiscount, freeMonthsUsed: months, adminFeesWaived: waived, total: round2(joiningDiscount + waived) };
}

export interface OwnerInsights {
  windowDays: number;
  busiestHours: Counted<number>[];
  busiestAreas: Counted<string>[];
  busiestStores: Counted<string>[];
  unanswered: { rides: number; deliveries: number; hours: Counted<number>[]; areas: Counted<string>[] };
  activityDrops: (ActivityDrop & { name: string })[];
  churnModel: { state: "PLANNED"; threshold: typeof CHURN_MODEL_THRESHOLD; membersWithHistory: number };
}

export const INSIGHT_WINDOW_DAYS = 30;

export async function ownerInsights(db: Db, now: Date = new Date()): Promise<OwnerInsights> {
  const since = new Date(now.getTime() - INSIGHT_WINDOW_DAYS * DAY_MS);
  const rides = await db.ride.findMany({
    where: { createdAt: { gte: since, lt: now }, customer: REAL_PEOPLE },
    select: { createdAt: true, pickupLat: true, pickupLng: true, acceptedAt: true, status: true },
  });
  const orders = await db.order.findMany({
    where: { createdAt: { gte: since, lt: now } },
    select: {
      createdAt: true,
      errandId: true,
      store: { select: { name: true } },
      delivery: { select: { assignedAt: true, createdAt: true } },
      deliveryLat: true,
      deliveryLng: true,
    },
  });

  const rideLate = now.getTime() - UNANSWERED_AFTER_MINUTES.RIDE * 60_000;
  const deliveryLate = now.getTime() - UNANSWERED_AFTER_MINUTES.DELIVERY * 60_000;
  const unansweredRides = rides.filter(
    (r) => r.acceptedAt === null && (r.status === "CANCELLED" || (r.status === "REQUESTED" && r.createdAt.getTime() < rideLate))
  );
  const unansweredOrders = orders.filter((o) => o.delivery !== null && o.delivery.assignedAt === null && o.delivery.createdAt.getTime() < deliveryLate);

  const storeCounts = new Map<string, number>();
  // An errand's delivery order only names where the rider collects; it is not the store's sale.
  for (const o of orders) if (o.errandId === null) storeCounts.set(o.store.name, (storeCounts.get(o.store.name) ?? 0) + 1);

  const jobs = await jobsBetween(db, new Date(now.getTime() - 2 * ACTIVITY_DROP.windowDays * DAY_MS), now);
  const drops = activityDrops(jobs, now);
  const names = new Map(
    (await db.user.findMany({ where: { id: { in: drops.map((d) => d.userId) } }, select: { id: true, name: true } })).map((u) => [u.id, u.name])
  );

  const historyFrom = new Date(now.getTime() - CHURN_MODEL_THRESHOLD.weeks * 7 * DAY_MS);
  const membersWithHistory = await db.membership.count({ where: { joinedAt: { lte: historyFrom } } });

  return {
    windowDays: INSIGHT_WINDOW_DAYS,
    busiestHours: busiestHours([...rides.map((r) => r.createdAt), ...orders.map((o) => o.createdAt)]).slice(0, 5),
    busiestAreas: busiestAreas(rides.map((r) => ({ lat: r.pickupLat, lng: r.pickupLng }))).slice(0, 5),
    busiestStores: [...storeCounts.entries()]
      .filter(([, c]) => c >= MIN_SHOWN_COUNT)
      .map(([key, count]) => ({ key, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5),
    unanswered: {
      rides: unansweredRides.length,
      deliveries: unansweredOrders.length,
      hours: busiestHours([...unansweredRides.map((r) => r.createdAt), ...unansweredOrders.map((o) => o.createdAt)]).slice(0, 5),
      areas: busiestAreas([
        ...unansweredRides.map((r) => ({ lat: r.pickupLat, lng: r.pickupLng })),
        ...unansweredOrders.map((o) => ({ lat: o.deliveryLat, lng: o.deliveryLng })),
      ]).slice(0, 5),
    },
    activityDrops: drops.map((d) => ({ ...d, name: names.get(d.userId) ?? "Unknown" })),
    churnModel: { state: "PLANNED", threshold: CHURN_MODEL_THRESHOLD, membersWithHistory },
  };
}

/** Used by the Fees page: the last 12 months, newest first, so the owner can bill one that ended. */
export function recentMonths(now: Date, count = 12): string[] {
  const months: string[] = [];
  let m = addMonths(monthKey(now), -1);
  for (let i = 0; i < count; i++) {
    months.push(m);
    m = addMonths(m, -1);
  }
  return months;
}
