import { describe, expect, it } from "@jest/globals";
import {
  REMINDER_RULE,
  clockText,
  decideReminder,
  findRideHabit,
  findWeekdayHabit,
  reminderMessage,
  saClock,
  type RideRecord,
} from "@ride/db/habits";

/**
 * Backlog R5: the "did you forget to order?" rule and the "ride to work" rule.
 * Rules, not models (PRACTICES ML-6). 18 December 2026 is a Friday.
 */

/** A South African wall-clock time as a Date. */
const sa = (day: string, hm: string) => new Date(`${day}T${hm}:00+02:00`);

const FRIDAY = "2026-12-18";
const PAST_FRIDAYS = ["2026-12-11", "2026-12-04", "2026-11-27", "2026-11-20"];

/** Orders at 10:50, 11:05 and 11:20 on three of the last four Fridays: the habit is 11:05. */
const habitOrders = [sa(PAST_FRIDAYS[0]!, "10:50"), sa(PAST_FRIDAYS[1]!, "11:05"), sa(PAST_FRIDAYS[3]!, "11:20")];

const base = { orderTimes: habitOrders, consented: true, remindedToday: false };

describe("South African time", () => {
  it("is UTC+2: 22:30 UTC on the 17th is 00:30 on Friday the 18th", () => {
    expect(saClock(new Date("2026-12-17T22:30:00Z"))).toEqual({ day: FRIDAY, weekday: 5, minute: 30 });
  });

  it("writes a minute of the day as a clock", () => {
    expect(clockText(665)).toBe("11:05");
    expect(clockText(0)).toBe("00:00");
  });
});

describe("the weekday habit", () => {
  it("is found on 3 of the last 4 same weekdays, at the median time", () => {
    expect(findWeekdayHabit(habitOrders, sa(FRIDAY, "09:00"))).toEqual({ minute: 665, matchedDays: 3, ofDays: 4 });
  });

  it("is not found on 2 of 4", () => {
    expect(findWeekdayHabit(habitOrders.slice(0, 2), sa(FRIDAY, "09:00"))).toBeNull();
  });

  it("counts only the same weekday: Thursdays say nothing about Friday", () => {
    const thursdays = ["2026-12-10", "2026-12-03", "2026-11-26", "2026-11-19"].map((d) => sa(d, "11:00"));
    expect(findWeekdayHabit(thursdays, sa(FRIDAY, "09:00"))).toBeNull();
  });

  it("needs about the same time: an hour apart is a different habit", () => {
    const spread = [sa(PAST_FRIDAYS[0]!, "11:00"), sa(PAST_FRIDAYS[1]!, "11:00"), sa(PAST_FRIDAYS[2]!, "12:00")];
    expect(findWeekdayHabit(spread, sa(FRIDAY, "09:00"))).toBeNull();
  });

  it("looks back four weeks only: a fifth Friday does not count", () => {
    const old = [sa(PAST_FRIDAYS[0]!, "11:00"), sa(PAST_FRIDAYS[1]!, "11:00"), sa("2026-11-13", "11:00")];
    expect(findWeekdayHabit(old, sa(FRIDAY, "09:00"))).toBeNull();
  });

  it("counts a day once, however many orders it has", () => {
    const oneDay = [sa(PAST_FRIDAYS[0]!, "11:00"), sa(PAST_FRIDAYS[0]!, "11:10"), sa(PAST_FRIDAYS[0]!, "11:20")];
    expect(findWeekdayHabit(oneDay, sa(FRIDAY, "09:00"))).toBeNull();
  });
});

describe("the reminder: the time window", () => {
  it("is sent from the usual time plus 30 minutes", () => {
    const d = decideReminder({ ...base, now: sa(FRIDAY, "11:35") });
    expect(d).toEqual({ send: true, habit: { minute: 665, matchedDays: 3, ofDays: 4 }, rule: "habit-rule-v1" });
  });

  it("is not sent before then", () => {
    expect(decideReminder({ ...base, now: sa(FRIDAY, "11:34") })).toMatchObject({ send: false, reason: "too-early" });
  });

  it("is not sent once the window has passed (90 minutes)", () => {
    expect(decideReminder({ ...base, now: sa(FRIDAY, "13:04") })).toMatchObject({ send: true });
    expect(decideReminder({ ...base, now: sa(FRIDAY, "13:05") })).toMatchObject({ send: false, reason: "too-late" });
  });

  it("is not sent when the customer already ordered today", () => {
    const d = decideReminder({ ...base, orderTimes: [...habitOrders, sa(FRIDAY, "08:15")], now: sa(FRIDAY, "11:40") });
    expect(d).toMatchObject({ send: false, reason: "ordered-today" });
  });

  it("is not sent without a habit", () => {
    expect(decideReminder({ ...base, orderTimes: [], now: sa(FRIDAY, "11:40") })).toEqual({ send: false, reason: "no-habit" });
  });
});

describe("the reminder: night silence", () => {
  // Fridays at 19:30: the reminder would be due at 20:00, which is already night.
  const evening = [sa(PAST_FRIDAYS[0]!, "19:30"), sa(PAST_FRIDAYS[1]!, "19:30"), sa(PAST_FRIDAYS[2]!, "19:30")];

  it("sends nothing from 20:00", () => {
    expect(decideReminder({ ...base, orderTimes: evening, now: sa(FRIDAY, "20:00") })).toEqual({ send: false, reason: "quiet-hours" });
    expect(decideReminder({ ...base, orderTimes: evening, now: sa(FRIDAY, "23:59") })).toEqual({ send: false, reason: "quiet-hours" });
  });

  it("sends nothing before 06:00, and may from 06:00", () => {
    const early = [sa(PAST_FRIDAYS[0]!, "05:20"), sa(PAST_FRIDAYS[1]!, "05:30"), sa(PAST_FRIDAYS[2]!, "05:30")];
    expect(decideReminder({ ...base, orderTimes: early, now: sa(FRIDAY, "05:59") })).toEqual({ send: false, reason: "quiet-hours" });
    expect(decideReminder({ ...base, orderTimes: early, now: sa(FRIDAY, "06:00") })).toMatchObject({ send: true });
  });

  it("uses the configured hours, not ones buried in the code", () => {
    const rule = { ...REMINDER_RULE, quietFromMinute: 11 * 60 };
    expect(decideReminder({ ...base, now: sa(FRIDAY, "11:40") }, rule)).toEqual({ send: false, reason: "quiet-hours" });
  });
});

describe("the reminder: once a day, and consent", () => {
  it("is not sent twice on one day", () => {
    expect(decideReminder({ ...base, remindedToday: true, now: sa(FRIDAY, "11:40") })).toEqual({
      send: false,
      reason: "already-reminded",
    });
  });

  it("is never sent without marketing consent, whatever the habit", () => {
    expect(decideReminder({ ...base, consented: false, now: sa(FRIDAY, "11:40") })).toEqual({ send: false, reason: "no-consent" });
  });

  it("says when the customer usually orders and how to turn it off", () => {
    const { title, body } = reminderMessage({ minute: 665, matchedDays: 3, ofDays: 4 });
    expect(title).toBe("Did you forget to order?");
    expect(body).toContain("11:05");
    expect(body).toContain("Turn these reminders off in your profile");
  });
});

describe("ride to work", () => {
  const home = { pickupLat: -25.0, pickupLng: 29.0, pickupAddress: "Home stop" };
  const work = { dropoffLat: -25.1, dropoffLng: 29.1, dropoffAddress: "Work gate" };
  const ride = (day: string, hm: string, over: Partial<RideRecord> = {}): RideRecord => ({
    createdAt: sa(day, hm),
    ...home,
    ...work,
    ...over,
  });
  // Monday to Wednesday of this week.
  const now = sa(FRIDAY, "06:30");

  it("is the same drop-off at about the same time on three weekdays", () => {
    const habit = findRideHabit([ride("2026-12-14", "07:00"), ride("2026-12-15", "07:10"), ride("2026-12-16", "07:30")], now);
    expect(habit).toMatchObject({ minute: 430, matchedDays: 3, dropoff: { address: "Work gate" }, pickup: { address: "Home stop" } });
  });

  it("ignores weekend rides", () => {
    expect(findRideHabit([ride("2026-12-12", "07:00"), ride("2026-12-13", "07:00"), ride("2026-12-14", "07:00")], now)).toBeNull();
  });

  it("needs the same place: a drop-off over half a kilometre away is another trip", () => {
    const elsewhere = { dropoffLat: -25.11, dropoffLng: 29.1 }; // about 1.1 km south
    expect(
      findRideHabit([ride("2026-12-14", "07:00"), ride("2026-12-15", "07:00"), ride("2026-12-16", "07:00", elsewhere)], now)
    ).toBeNull();
  });
});
