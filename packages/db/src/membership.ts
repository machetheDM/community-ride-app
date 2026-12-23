import { recordAuditStrict, type AuditWriter } from "./audit";
import type { PrismaClient } from "./generated/prisma/index";

/**
 * Membership fees (backlog R6, ADR 0015): the joining fee, the monthly
 * administration fee and the launch offer.
 *
 * - The normal plan is a `FeeSchedule` version; the newest one in force applies.
 * - A member's terms are copied to their `Membership` when an admin approves
 *   them, so a later change to the plan or the offer never changes what they
 *   were promised.
 * - Money is ledger events (AGENTS.md non-negotiable 3): JOINING_FEE_DUE and
 *   JOINING_FEE_PAID, ADMIN_FEE_DUE and ADMIN_FEE_PAID. Balances are derived.
 * - A free month raises nothing. The waiver is not money owed or paid, so it is
 *   not a ledger row; it is a fact of the member's terms (`freeAdminMonths`), and
 *   the offer's cost is worked out from those terms and the months worked.
 *
 * Months are South African calendar months (UTC+2 all year, no daylight saving),
 * written "YYYY-MM".
 */

export const SA_OFFSET_MS = 2 * 60 * 60_000;

export const JOINING_SOURCE = "JOINING";
export const ADMIN_FEE_SOURCE = "ADMIN_FEE";
export const ADMIN_FEE_AUDIT_ACTION = "membership.admin_fee.raise";

export type MemberKindName = "DRIVER" | "RIDER" | "ERRAND_AGENT";

/** The fee plans: Errand Agents have their own (R300 and R100, the owner's decision of 20 December 2026). */
export type FeePlanName = "STANDARD" | "ERRAND_AGENT";
export const FEE_PLANS: readonly FeePlanName[] = ["STANDARD", "ERRAND_AGENT"];

export function planFor(kind: MemberKindName | string): FeePlanName {
  return kind === "ERRAND_AGENT" ? "ERRAND_AGENT" : "STANDARD";
}
export type PaymentMethodName = "EFT" | "CASH";

// ─── Months ────────────────────────────────────────────────────

const MONTH_KEY = /^(\d{4})-(0[1-9]|1[0-2])$/;

export function isMonthKey(value: unknown): value is string {
  return typeof value === "string" && MONTH_KEY.test(value);
}

/** The South African month `at` falls in. */
export function monthKey(at: Date): string {
  const sa = new Date(at.getTime() + SA_OFFSET_MS);
  return `${sa.getUTCFullYear()}-${String(sa.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** `key` moved by `n` months (negative goes back). */
export function addMonths(key: string, n: number): string {
  const m = MONTH_KEY.exec(key);
  if (!m) throw new Error(`Not a month: ${key}`);
  const index = Number(m[1]) * 12 + (Number(m[2]) - 1) + n;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** Months from `from` to `to`, counting both, or 0 when `to` is earlier. */
export function monthsBetween(from: string, to: string): number {
  const a = MONTH_KEY.exec(from);
  const b = MONTH_KEY.exec(to);
  if (!a || !b) throw new Error("Not a month");
  const diff = Number(b[1]) * 12 + Number(b[2]) - (Number(a[1]) * 12 + Number(a[2]));
  return diff < 0 ? 0 : diff + 1;
}

/** The instants a South African month starts and ends (end exclusive). */
export function monthRange(key: string): { start: Date; end: Date } {
  const m = MONTH_KEY.exec(key);
  if (!m) throw new Error(`Not a month: ${key}`);
  const start = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 1) - SA_OFFSET_MS);
  const next = MONTH_KEY.exec(addMonths(key, 1))!;
  const end = new Date(Date.UTC(Number(next[1]), Number(next[2]) - 1, 1) - SA_OFFSET_MS);
  return { start, end };
}

/** The last whole month before `now`: the one a run of the fee job bills. */
export function lastCompleteMonth(now: Date): string {
  return addMonths(monthKey(now), -1);
}

// ─── Terms ─────────────────────────────────────────────────────

export interface FeeScheduleTerms {
  id: string;
  joiningFee: number;
  adminFeeMonthly: number;
  effectiveFrom: Date;
}

export interface PromotionTerms {
  id: string;
  name: string;
  joiningFee: number;
  freeAdminMonths: number;
  startsAt: Date;
  endsAt: Date;
}

/** The plan in force at `at`: the newest version whose start has passed, or null. */
export function scheduleInForce<T extends { effectiveFrom: Date }>(schedules: T[], at: Date): T | null {
  let best: T | null = null;
  for (const s of schedules) {
    if (s.effectiveFrom.getTime() > at.getTime()) continue;
    if (!best || s.effectiveFrom.getTime() > best.effectiveFrom.getTime()) best = s;
  }
  return best;
}

/** Whether an offer runs at `at`: from its start, up to but not including its end. */
export function promotionRunning(p: { startsAt: Date; endsAt: Date }, at: Date): boolean {
  return p.startsAt.getTime() <= at.getTime() && at.getTime() < p.endsAt.getTime();
}

/** The offer running at `at`. If two overlap, the cheaper joining fee wins: the member gets the better deal. */
export function runningPromotion<T extends { startsAt: Date; endsAt: Date; joiningFee: number }>(promotions: T[], at: Date): T | null {
  const running = promotions.filter((p) => promotionRunning(p, at));
  running.sort((a, b) => a.joiningFee - b.joiningFee);
  return running[0] ?? null;
}

export interface NewMemberTerms {
  feeScheduleId: string;
  promotionId: string | null;
  normalJoiningFee: number;
  joiningFee: number;
  freeAdminMonths: number;
  adminFeeFromMonth: string;
}

/**
 * What a member approved at `at` is charged. The month they join is their first
 * month; an offer's free months start with it. An offer never raises a fee: a
 * "discounted" joining fee above the normal one is ignored.
 */
export function termsForNewMember(schedule: FeeScheduleTerms, promotion: PromotionTerms | null, at: Date): NewMemberTerms {
  const joinMonth = monthKey(at);
  const applies = promotion !== null && promotionRunning(promotion, at);
  const joiningFee = applies ? Math.min(promotion.joiningFee, schedule.joiningFee) : schedule.joiningFee;
  const freeAdminMonths = applies ? Math.max(0, Math.floor(promotion.freeAdminMonths)) : 0;
  return {
    feeScheduleId: schedule.id,
    promotionId: applies ? promotion.id : null,
    normalJoiningFee: schedule.joiningFee,
    joiningFee,
    freeAdminMonths,
    adminFeeFromMonth: addMonths(joinMonth, freeAdminMonths),
  };
}

export interface OfferText {
  /** "R300, now R150", or "R300" with no offer. */
  joining: string;
  /** "3 months free", or null with no offer or no free months. */
  adminFee: string | null;
  /** "R150 a month". */
  adminFeeMonthly: string;
}

/** Rands as people write them: "R300", or "R12.50" when there are cents. */
export function rand(amount: number): string {
  return Number.isInteger(amount) ? `R${amount}` : `R${amount.toFixed(2)}`;
}

/** The offer as the screens show it, from the server's values only. */
export function offerText(schedule: { joiningFee: number; adminFeeMonthly: number }, promotion: { joiningFee: number; freeAdminMonths: number } | null): OfferText {
  const discounted = promotion !== null && promotion.joiningFee < schedule.joiningFee;
  const months = promotion?.freeAdminMonths ?? 0;
  return {
    joining: discounted ? `${rand(schedule.joiningFee)}, now ${rand(promotion.joiningFee)}` : rand(schedule.joiningFee),
    adminFee: months > 0 ? `${months} month${months === 1 ? "" : "s"} free` : null,
    adminFeeMonthly: `${rand(schedule.adminFeeMonthly)} a month`,
  };
}

// ─── Balances ──────────────────────────────────────────────────

const cents = (amount: unknown) => Math.round(Number(String(amount)) * 100);

/** What a member still owes on their joining fee, derived from the ledger. */
export function joiningFeeOutstanding(entries: { kind: string; amount: unknown }[]): number {
  let total = 0;
  for (const e of entries) {
    const value = cents(e.amount);
    if (!Number.isFinite(value)) continue;
    if (e.kind === "JOINING_FEE_DUE") total += value;
    else if (e.kind === "JOINING_FEE_PAID") total -= value;
  }
  return total / 100;
}

/** What a member still owes in administration fees, derived from the ledger. */
export function adminFeeOutstanding(entries: { kind: string; amount: unknown }[]): number {
  let total = 0;
  for (const e of entries) {
    const value = cents(e.amount);
    if (!Number.isFinite(value)) continue;
    if (e.kind === "ADMIN_FEE_DUE") total += value;
    else if (e.kind === "ADMIN_FEE_PAID") total -= value;
  }
  return total / 100;
}

/** Why a member may not go online because of the joining fee, or null. */
export function joiningRefusal(outstanding: number): string | null {
  return outstanding > 0
    ? `Your joining fee of R${outstanding.toFixed(2)} is not paid yet. Pay it by EFT or cash, and an admin will record it.`
    : null;
}

/**
 * The month's administration fee for one member, or 0: nothing before their
 * first billable month (which is where free months end), and nothing for a
 * month they did not work (ADR 0015, proposed to the owner).
 */
export function adminFeeFor(member: { adminFeeFromMonth: string }, month: string, active: boolean, adminFeeMonthly: number): number {
  if (!active) return 0;
  if (month < member.adminFeeFromMonth) return 0;
  return Math.max(0, adminFeeMonthly);
}

/**
 * Free months a member has used: months from joining, before their first
 * billable month, up to `through`, in which they worked. A free month they did
 * not work would not have been billed anyway, so it costs the offer nothing.
 */
export function freeMonthsUsed(member: { joinMonth: string; adminFeeFromMonth: string }, activeMonths: Set<string>, through: string): string[] {
  const used: string[] = [];
  for (let m = member.joinMonth; m < member.adminFeeFromMonth && m <= through; m = addMonths(m, 1)) {
    if (activeMonths.has(m)) used.push(m);
  }
  return used;
}

// ─── Database steps ───────────────────────────────────────────

type Db = Pick<PrismaClient, "membership" | "feeSchedule" | "ledgerEntry" | "$queryRaw"> & AuditWriter;

/** The version of `plan` in force at `at`, read from the database. */
export async function feeScheduleAt(
  db: Pick<PrismaClient, "feeSchedule">,
  at: Date,
  plan: FeePlanName = "STANDARD"
): Promise<FeeScheduleTerms | null> {
  const row = await db.feeSchedule.findFirst({
    where: { effectiveFrom: { lte: at }, plan },
    orderBy: [{ effectiveFrom: "desc" }, { createdAt: "desc" }],
    select: { id: true, joiningFee: true, adminFeeMonthly: true, effectiveFrom: true },
  });
  return row ? { ...row, joiningFee: Number(row.joiningFee), adminFeeMonthly: Number(row.adminFeeMonthly) } : null;
}

/** The offer running at `at`, read from the database. */
export async function promotionAt(db: Pick<PrismaClient, "promotion">, at: Date): Promise<PromotionTerms | null> {
  const rows = await db.promotion.findMany({
    where: { startsAt: { lte: at }, endsAt: { gt: at } },
    select: { id: true, name: true, joiningFee: true, freeAdminMonths: true, startsAt: true, endsAt: true },
  });
  return runningPromotion(
    rows.map((r) => ({ ...r, joiningFee: Number(r.joiningFee) })),
    at
  );
}

/**
 * The users who completed at least one ride, event trip or delivery in
 * [start, end): "active" for the administration fee and the dashboard.
 */
export async function activeMemberIds(db: Pick<PrismaClient, "$queryRaw">, start: Date, end: Date): Promise<Set<string>> {
  const rows = await db.$queryRaw<{ userId: string }[]>`
    SELECT d."userId" FROM ride."Ride" r JOIN ride."Driver" d ON d.id = r."driverId"
      WHERE r.status = 'COMPLETED' AND r."completedAt" >= ${start} AND r."completedAt" < ${end}
    UNION
    SELECT d."userId" FROM ride."GroupTrip" g JOIN ride."Driver" d ON d.id = g."driverId"
      WHERE g.status = 'COMPLETED' AND g."completedAt" >= ${start} AND g."completedAt" < ${end}
    UNION
    SELECT rd."userId" FROM ride."Delivery" v JOIN ride."Rider" rd ON rd.id = v."riderId"
      WHERE v.status = 'DELIVERED' AND v."deliveredAt" >= ${start} AND v."deliveredAt" < ${end}
    UNION
    SELECT e."payeeUserId" FROM ride."Errand" e
      WHERE e.kind = 'SHOPPER' AND e.status = 'DELIVERED' AND e."deliveredAt" >= ${start} AND e."deliveredAt" < ${end}`;
  return new Set(rows.map((r) => r.userId));
}

export interface RaiseResult {
  month: string;
  members: number;
  raised: number;
  alreadyRaised: number;
  free: number;
  inactive: number;
  adminFeeMonthly: number;
}

/**
 * Raises one month's administration fees: an ADMIN_FEE_DUE row for each member
 * who joined by the month's end, is past their free months and worked in it.
 *
 * Idempotent: the row's source is (ADMIN_FEE, "<user>:<month>") and the ledger is
 * unique on (kind, sourceType, sourceId), so a second run, or two at once, raises
 * nothing new. Only a month that has ended can be billed: activity is not known
 * before. The fee is the plan in force on the month's first day.
 */
export async function raiseAdminFees(
  db: Db,
  month: string,
  options: { now?: Date; actor?: { userId: string; role: string } | null; ip?: string | null } = {}
): Promise<RaiseResult> {
  if (!isMonthKey(month)) throw new Error(`Not a month: ${month}`);
  const now = options.now ?? new Date();
  const { start, end } = monthRange(month);
  if (end.getTime() > now.getTime()) throw new Error(`${month} has not ended yet`);

  // Each plan's version in force on the month's first day: Errand Agents pay their own fee.
  const feeByPlan = new Map<FeePlanName, number>();
  for (const plan of FEE_PLANS) feeByPlan.set(plan, (await feeScheduleAt(db, start, plan))?.adminFeeMonthly ?? 0);
  const adminFeeMonthly = feeByPlan.get("STANDARD") ?? 0;
  const members = await db.membership.findMany({
    // A deleted account owes nothing more (ADR 0019).
    where: { joinedAt: { lt: end }, user: { deletedAt: null } },
    select: { userId: true, adminFeeFromMonth: true, kind: true },
  });
  const active = await activeMemberIds(db, start, end);

  const result: RaiseResult = { month, members: members.length, raised: 0, alreadyRaised: 0, free: 0, inactive: 0, adminFeeMonthly };
  const rows: { operatorUserId: string; kind: "ADMIN_FEE_DUE"; amount: string; sourceType: string; sourceId: string; note: string }[] = [];
  for (const m of members) {
    if (month < m.adminFeeFromMonth) {
      result.free += 1;
      continue;
    }
    if (!active.has(m.userId)) {
      result.inactive += 1;
      continue;
    }
    const fee = adminFeeFor(m, month, true, feeByPlan.get(planFor(m.kind)) ?? 0);
    if (fee <= 0) continue;
    rows.push({
      operatorUserId: m.userId,
      kind: "ADMIN_FEE_DUE",
      amount: fee.toFixed(2),
      sourceType: ADMIN_FEE_SOURCE,
      sourceId: `${m.userId}:${month}`,
      note: `Administration fee, ${month}`,
    });
  }
  if (rows.length > 0) {
    const { count } = await db.ledgerEntry.createMany({ data: rows, skipDuplicates: true });
    result.raised = count;
    result.alreadyRaised = rows.length - count;
  }

  await recordAuditStrict(db, {
    actorUserId: options.actor?.userId ?? null,
    actorRole: options.actor?.role ?? null,
    action: ADMIN_FEE_AUDIT_ACTION,
    entityType: "LedgerEntry",
    entityId: month,
    ip: options.ip ?? null,
    detail: { ...result },
  });
  return result;
}
