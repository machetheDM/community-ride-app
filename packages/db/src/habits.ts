/**
 * Habits read from a customer's own history (`@ride/db/habits`; backlog R5).
 *
 * These are RULES, not models, and are labelled as rules wherever they show
 * (PRACTICES ML-6). A trained habit model may replace the reminder rule only
 * after it beats it on held-out weeks, and only once there is enough history:
 * docs/ai/customer-intelligence-plan.md. Until then nothing here learns anything.
 *
 * Pure: no database, no clock. The caller passes `now` and the rows, so every
 * branch is tested with fixed times (apps/api/src/test/unit/habits.test.ts).
 *
 * Times are South African Standard Time, UTC+2 all year (South Africa has no
 * daylight saving), so a fixed offset is exact.
 */

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;
export const SA_OFFSET_MS = 2 * 60 * MINUTE_MS;

/** A moment as a South African clock and calendar shows it. */
export interface SaClock {
  /** "2026-12-18" */
  day: string;
  /** 0 is Sunday, as `Date.getUTCDay`. */
  weekday: number;
  /** Minutes after midnight, 0 to 1439. */
  minute: number;
}

export function saClock(at: Date): SaClock {
  const shifted = new Date(at.getTime() + SA_OFFSET_MS);
  return {
    day: shifted.toISOString().slice(0, 10),
    weekday: shifted.getUTCDay(),
    minute: shifted.getUTCHours() * 60 + shifted.getUTCMinutes(),
  };
}

/** The South African day `days` before `day` ("2026-12-18", 7 → "2026-12-11"). */
export function saDayMinus(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) - days * DAY_MS).toISOString().slice(0, 10);
}

/** "11:05" for 665. */
export function clockText(minute: number): string {
  const m = ((Math.round(minute) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : Math.round((sorted[mid - 1]! + sorted[mid]!) / 2);
}

// ─── The "did you forget to order?" reminder ─────────────────

/**
 * The owner's approved defaults (17 December 2026, backlog R5 questions 7 and 8).
 * A setting, passed in, never a constant buried in a branch: the job reads it
 * from here and a test can pass another.
 */
export const REMINDER_RULE = {
  /** Recorded on every reminder, so a later model's reminders are told apart. */
  version: "habit-rule-v1",
  /** How many of the same weekdays back to look: the last four Fridays, say. */
  lookbackWeeks: 4,
  /** "At least 3 of the last 4." */
  minMatchedDays: 3,
  /** "About the same time": within this many minutes either side. */
  toleranceMinutes: 45,
  /** Wait this long after the usual time before asking. */
  graceMinutes: 30,
  /** After that, ask only within this window, so a late job never asks at tea time about lunch. */
  windowMinutes: 90,
  /** No reminder from 20:00 ... */
  quietFromMinute: 20 * 60,
  /** ... until 06:00, South African time. */
  quietUntilMinute: 6 * 60,
} as const;

export type ReminderRule = { -readonly [K in keyof typeof REMINDER_RULE]: (typeof REMINDER_RULE)[K] };

export interface Habit {
  /** The usual time, minutes after midnight, South African time. */
  minute: number;
  /** How many of the looked-at days had an order near it. */
  matchedDays: number;
  /** How many days were looked at. */
  ofDays: number;
}

/**
 * The usual order time on today's weekday, if there is one: a time with an
 * order within `toleranceMinutes` of it on at least `minMatchedDays` of the last
 * `lookbackWeeks` same weekdays. Today's own orders are not part of the habit.
 */
export function findWeekdayHabit(orderTimes: Date[], now: Date, rule: ReminderRule = REMINDER_RULE): Habit | null {
  const today = saClock(now).day;
  const days = Array.from({ length: rule.lookbackWeeks }, (_, i) => saDayMinus(today, 7 * (i + 1)));
  const minutesByDay = new Map<string, number[]>(days.map((d) => [d, []]));
  for (const at of orderTimes) {
    const c = saClock(at);
    minutesByDay.get(c.day)?.push(c.minute);
  }

  let best: { matched: number[]; candidate: number } | null = null;
  const candidates = [...minutesByDay.values()].flat().sort((a, b) => a - b);
  for (const candidate of candidates) {
    // Per day, the order nearest the candidate, if it is near enough.
    const matched: number[] = [];
    for (const minutes of minutesByDay.values()) {
      let nearest: number | null = null;
      for (const m of minutes) {
        if (Math.abs(m - candidate) <= rule.toleranceMinutes && (nearest === null || Math.abs(m - candidate) < Math.abs(nearest - candidate))) {
          nearest = m;
        }
      }
      if (nearest !== null) matched.push(nearest);
    }
    // Strictly more: ties keep the earliest candidate, so the answer never depends on row order.
    if (!best || matched.length > best.matched.length) best = { matched, candidate };
  }

  if (!best || best.matched.length < rule.minMatchedDays) return null;
  return { minute: median(best.matched), matchedDays: best.matched.length, ofDays: rule.lookbackWeeks };
}

export type ReminderDecision =
  | { send: true; habit: Habit; rule: string }
  | {
      send: false;
      reason: "no-consent" | "quiet-hours" | "already-reminded" | "no-habit" | "ordered-today" | "too-early" | "too-late";
      habit?: Habit;
    };

export interface ReminderInput {
  now: Date;
  /** When the customer placed each order, cancelled ones left out, at least the last `lookbackWeeks` weeks and today. */
  orderTimes: Date[];
  /** Marketing consent (POPIA s69). Without it, nothing else is looked at. */
  consented: boolean;
  /** A reminder already recorded for today's South African date. */
  remindedToday: boolean;
}

/**
 * Should this customer get a "did you forget to order?" push now?
 *
 * The order of the checks is the order of what matters: consent first, then the
 * quiet hours, then once a day, and only then the habit itself.
 */
export function decideReminder(input: ReminderInput, rule: ReminderRule = REMINDER_RULE): ReminderDecision {
  if (!input.consented) return { send: false, reason: "no-consent" };

  const clock = saClock(input.now);
  if (clock.minute >= rule.quietFromMinute || clock.minute < rule.quietUntilMinute) {
    return { send: false, reason: "quiet-hours" };
  }
  if (input.remindedToday) return { send: false, reason: "already-reminded" };

  const habit = findWeekdayHabit(input.orderTimes, input.now, rule);
  if (!habit) return { send: false, reason: "no-habit" };

  const orderedToday = input.orderTimes.some((at) => at.getTime() <= input.now.getTime() && saClock(at).day === clock.day);
  if (orderedToday) return { send: false, reason: "ordered-today", habit };

  const from = habit.minute + rule.graceMinutes;
  if (clock.minute < from) return { send: false, reason: "too-early", habit };
  if (clock.minute >= from + rule.windowMinutes) return { send: false, reason: "too-late", habit };

  return { send: true, habit, rule: rule.version };
}

/** What the push says. Plain, and it says why the customer is getting it. */
export function reminderMessage(habit: Habit): { title: string; body: string } {
  return {
    title: "Did you forget to order?",
    body:
      `You usually order around ${clockText(habit.minute)} on this day. ` +
      "Tap to order now. Turn these reminders off in your profile.",
  };
}

// ─── "Ride to work" ──────────────────────────────────────────

export const RIDE_HABIT_RULE = {
  version: "ride-habit-rule-v1",
  /** Weekday rides over the last four weeks. */
  lookbackDays: 28,
  /** On at least three different days ... */
  minMatchedDays: 3,
  /** ... at about the same time ... */
  toleranceMinutes: 45,
  /** ... to about the same place. */
  sameDropoffKm: 0.5,
} as const;

export interface RideRecord {
  createdAt: Date;
  pickupLat: number;
  pickupLng: number;
  pickupAddress: string;
  dropoffLat: number;
  dropoffLng: number;
  dropoffAddress: string;
}

export interface RideHabit {
  minute: number;
  matchedDays: number;
  pickup: { lat: number; lng: number; address: string };
  dropoff: { lat: number; lng: number; address: string };
}

function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/**
 * The weekday ride the customer usually asks for: the same drop-off (within
 * `sameDropoffKm`) at about the same time on at least `minMatchedDays` days of
 * the last `lookbackDays`. The most recent matching ride gives the addresses.
 */
export function findRideHabit(rides: RideRecord[], now: Date, rule: typeof RIDE_HABIT_RULE = RIDE_HABIT_RULE): RideHabit | null {
  const since = now.getTime() - rule.lookbackDays * DAY_MS;
  const weekday = rides
    .filter((r) => r.createdAt.getTime() >= since && r.createdAt.getTime() <= now.getTime())
    .filter((r) => {
      const w = saClock(r.createdAt).weekday;
      return w >= 1 && w <= 5;
    })
    .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());

  let best: { days: Map<string, RideRecord>; } | null = null;
  for (const candidate of weekday) {
    const cMinute = saClock(candidate.createdAt).minute;
    const cDrop = { lat: candidate.dropoffLat, lng: candidate.dropoffLng };
    const days = new Map<string, RideRecord>();
    for (const r of weekday) {
      const c = saClock(r.createdAt);
      if (Math.abs(c.minute - cMinute) <= rule.toleranceMinutes && km(cDrop, { lat: r.dropoffLat, lng: r.dropoffLng }) <= rule.sameDropoffKm) {
        days.set(c.day, r); // sorted ascending: the latest ride that day wins
      }
    }
    if (!best || days.size > best.days.size) best = { days };
  }

  if (!best || best.days.size < rule.minMatchedDays) return null;
  const matched = [...best.days.values()];
  const latest = matched[matched.length - 1]!;
  return {
    minute: median(matched.map((r) => saClock(r.createdAt).minute)),
    matchedDays: matched.length,
    pickup: { lat: latest.pickupLat, lng: latest.pickupLng, address: latest.pickupAddress },
    dropoff: { lat: latest.dropoffLat, lng: latest.dropoffLng, address: latest.dropoffAddress },
  };
}
