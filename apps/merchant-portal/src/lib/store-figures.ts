/**
 * The store dashboard's figures, worked out from rows the page has already read. Pure, so
 * they are tested without a database (apps/api/src/test/unit/store-figures.test.ts).
 *
 * Days and hours are South African (UTC+2 all year, no daylight saving), whatever zone the
 * server runs in: Cloud Run's clock is UTC, where a day would start at 02:00 for the store.
 */
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
const SAST_OFFSET_MS = 2 * HOUR_MS;

/** The moment the South African day holding `at` began. */
export function startOfSaDay(at: Date): Date {
  return new Date(Math.floor((at.getTime() + SAST_OFFSET_MS) / DAY_MS) * DAY_MS - SAST_OFFSET_MS);
}

/** The first moment of the window of `days` South African days that ends with today. */
export function windowStart(now: Date, days: number): Date {
  return new Date(startOfSaDay(now).getTime() - (days - 1) * DAY_MS);
}

/** The hour in South Africa, 0 to 23. */
export function saHour(at: Date): number {
  return new Date(at.getTime() + SAST_OFFSET_MS).getUTCHours();
}

export interface Sale {
  /** When it was delivered: a sale counts on the day the customer received it. */
  at: Date;
  /** The goods only, in rands. The delivery fee is the rider's, so it is never a store's sale. */
  goods: number;
}

export interface DaySales {
  start: Date;
  goods: number;
  orders: number;
  today: boolean;
}

/** Goods sold on each of the last `days` South African days, oldest first; a day without sales is 0. */
export function salesByDay(sales: Sale[], now: Date, days: number): DaySales[] {
  const first = windowStart(now, days).getTime();
  const out: DaySales[] = Array.from({ length: days }, (_, i) => ({ start: new Date(first + i * DAY_MS), goods: 0, orders: 0, today: i === days - 1 }));
  for (const s of sales) {
    const day = out[Math.floor((s.at.getTime() - first) / DAY_MS)];
    if (!day || s.at > now) continue;
    day.goods = Math.round((day.goods + s.goods) * 100) / 100;
    day.orders += 1;
  }
  return out;
}

/** Sums `value` over the rows that fall today up to now, and yesterday up to the same time of day. */
export function todayAgainstYesterday<T>(rows: T[], at: (row: T) => Date, value: (row: T) => number, now: Date): { today: number; yesterday: number } {
  const start = startOfSaDay(now).getTime();
  let today = 0;
  let yesterday = 0;
  for (const row of rows) {
    const t = at(row).getTime();
    if (t >= start && t <= now.getTime()) today += value(row);
    else if (t >= start - DAY_MS && t <= now.getTime() - DAY_MS) yesterday += value(row);
  }
  return { today: Math.round(today * 100) / 100, yesterday: Math.round(yesterday * 100) / 100 };
}

export interface SoFar {
  at: Date;
  today: number;
  /** Yesterday up to the same time of day. */
  yesterday: number;
}

/**
 * Goods sold so far, added up hour by hour, today beside yesterday, for the overview's line. From
 * 06:00, or the hour of the first sale on either day if that was earlier, to now. Its last point
 * is the two figures `todayAgainstYesterday` gives.
 */
export function soldSoFar(sales: Sale[], now: Date): SoFar[] {
  const start = startOfSaDay(now).getTime();
  const end = now.getTime();
  // Each sale as a moment of today: yesterday's moved on a day, and only up to now.
  const moved = sales.flatMap((s) => {
    const t = s.at.getTime();
    if (t >= start && t <= end) return [{ t, goods: s.goods, today: true }];
    if (t >= start - DAY_MS && t <= end - DAY_MS) return [{ t: t + DAY_MS, goods: s.goods, today: false }];
    return [];
  });
  const hourOf = (t: number) => Math.floor((t - start) / HOUR_MS);
  const first = Math.min(6, Math.max(0, hourOf(end) - 1), ...moved.map((m) => hourOf(m.t)));
  const times: number[] = [];
  for (let t = start + first * HOUR_MS; t < end; t += HOUR_MS) times.push(t);
  times.push(end);
  const upTo = (t: number, today: boolean) => Math.round(moved.reduce((sum, m) => sum + (m.today === today && m.t <= t ? m.goods : 0), 0) * 100) / 100;
  return times.map((t) => ({ at: new Date(t), today: upTo(t, true), yesterday: upTo(t, false) }));
}

/** Fewer finished orders than this say nothing about a store's usual time, so nothing is marked slow. */
export const USUAL_FROM_ORDERS = 5;

/** The store's usual minutes from placed to ready, the middle of `orders`, or null with too few to say. */
export function usualMinutes(orders: { createdAt: Date; readyAt: Date | null }[]): number | null {
  const minutes = orders.flatMap((o) => (o.readyAt ? [(o.readyAt.getTime() - o.createdAt.getTime()) / 60_000] : []));
  return minutes.length < USUAL_FROM_ORDERS ? null : median(minutes);
}

/** Waiting more than twice the store's own usual time. We promise no time, so this is never called late. */
export function waitsLong(createdAt: Date, now: Date, usual: number | null): boolean {
  return usual !== null && (now.getTime() - createdAt.getTime()) / 60_000 > usual * 2;
}

/** The middle value, or null with nothing to measure. A median, so one forgotten order does not move it. */
export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? (sorted[mid] as number) : ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2;
}

/** "R 5 341" or, with cents, "R 5 341.50": a space between thousands, as South African prices are written. */
export function rand(amount: number, cents = false): string {
  const [whole, part] = Math.abs(amount).toFixed(cents ? 2 : 0).split(".");
  const grouped = (whole as string).replace(/\B(?=(\d{3})+$)/g, "\u00a0");
  return `${amount < 0 ? "−" : ""}R\u00a0${grouped}${part ? `.${part}` : ""}`;
}

/** How long ago, short enough for a card: "just now", "8 min", "2 h 5 min", "3 days". */
export function waited(from: Date, now: Date): string {
  const mins = Math.floor((now.getTime() - from.getTime()) / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min`;
  if (mins < 48 * 60) return mins % 60 ? `${Math.floor(mins / 60)} h ${mins % 60} min` : `${Math.floor(mins / 60)} h`;
  return `${Math.floor(mins / 1440)} days`;
}
