import { describe, expect, it } from "@jest/globals";
import { earningsSince, earningsSummary } from "@/lib/earnings";

/** 28 December 2026, 00:30 in South Africa: still the 27th in UTC. */
const now = new Date("2026-12-27T22:30:00Z");

describe("earnings by day", () => {
  it("starts the day at midnight in South Africa, not in UTC", () => {
    expect(earningsSince(now, 1).toISOString()).toBe("2026-12-27T22:00:00.000Z");
    const { days, today } = earningsSummary(
      [
        { at: new Date("2026-12-27T22:10:00Z"), amount: 78 },
        { at: new Date("2026-12-27T21:50:00Z"), amount: 49 },
      ],
      now,
    );
    expect(days.map((d) => d.date)).toEqual(["2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27", "2026-12-28"]);
    expect(today).toEqual({ amount: 78, jobs: 1 });
    expect(days[5]).toEqual({ date: "2026-12-27", amount: 49, jobs: 1 });
  });

  it("adds in cents, and keeps the week, the month and older work apart", () => {
    const { today, week, month } = earningsSummary(
      [
        { at: now, amount: 0.1 },
        { at: now, amount: 0.2 },
        { at: new Date("2026-12-10T10:00:00Z"), amount: 40 },
        { at: new Date("2026-11-01T10:00:00Z"), amount: 1000 },
      ],
      now,
    );
    expect(today).toEqual({ amount: 0.3, jobs: 2 });
    expect(week).toEqual({ amount: 0.3, jobs: 2 });
    expect(month).toEqual({ amount: 40.3, jobs: 3 });
  });

  it("answers seven empty days when there was no work", () => {
    const { days, week } = earningsSummary([], now);
    expect(days).toHaveLength(7);
    expect(week).toEqual({ amount: 0, jobs: 0 });
  });
});
