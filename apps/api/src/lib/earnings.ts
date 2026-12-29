/**
 * What an operator took, day by day, for the driver app's home and Earnings screens. Pure, so
 * the days are tested without a database (src/test/unit/earnings.test.ts).
 *
 * Days are South African (UTC+2 all year, no daylight saving), whatever zone the server or the
 * phone is in: Cloud Run's clock is UTC, where a day would start at 02:00 for the driver.
 */
const DAY_MS = 86_400_000;
const SAST_OFFSET_MS = 7_200_000;

/** Enough for "Last 30 days". */
export const EARNING_DAYS = 30;

/** One finished job: a ride, an event trip or a delivery, and what the customer paid for it. */
export interface EarnedJob {
  at: Date;
  amount: number;
}

export interface EarnedDay {
  /** The South African date, "2026-12-28". */
  date: string;
  amount: number;
  jobs: number;
}

/** The first moment of the window of `days` South African days that ends with today. */
export function earningsSince(now: Date, days = EARNING_DAYS): Date {
  const today = Math.floor((now.getTime() + SAST_OFFSET_MS) / DAY_MS) * DAY_MS - SAST_OFFSET_MS;
  return new Date(today - (days - 1) * DAY_MS);
}

const cents = (rands: number) => Math.round(rands * 100);

const total = (days: EarnedDay[]) => ({
  amount: days.reduce((sum, d) => sum + cents(d.amount), 0) / 100,
  jobs: days.reduce((n, d) => n + d.jobs, 0),
});

/** The last seven days one by one, oldest first and today last, and the totals the screens show. */
export function earningsSummary(jobs: EarnedJob[], now: Date) {
  const since = earningsSince(now).getTime();
  const days: EarnedDay[] = Array.from({ length: EARNING_DAYS }, (_, i) => ({
    date: new Date(since + i * DAY_MS + SAST_OFFSET_MS).toISOString().slice(0, 10),
    amount: 0,
    jobs: 0,
  }));
  for (const job of jobs) {
    const day = days[Math.floor((job.at.getTime() - since) / DAY_MS)];
    if (!day) continue;
    day.amount = (cents(day.amount) + cents(job.amount)) / 100;
    day.jobs += 1;
  }
  const week = days.slice(-7);
  return { days: week, today: total(days.slice(-1)), week: total(week), month: total(days) };
}
