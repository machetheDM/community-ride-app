import { describe, expect, it } from "@jest/globals";
import { median, rand, saHour, salesByDay, soldSoFar, startOfSaDay, todayAgainstYesterday, usualMinutes, waited, waitsLong, windowStart } from "../../../../merchant-portal/src/lib/store-figures";

/** The store dashboard's figures (apps/merchant-portal/src/lib/store-figures.ts). */
const at = (iso: string) => new Date(iso);

describe("the South African day", () => {
  it("starts at midnight in South Africa, not at the server's", () => {
    expect(startOfSaDay(at("2026-12-22T09:00:00Z")).toISOString()).toBe("2026-12-21T22:00:00.000Z");
    // 01:30 in South Africa is still yesterday in UTC, where the old check started the day.
    expect(startOfSaDay(at("2026-12-21T23:30:00Z")).toISOString()).toBe("2026-12-21T22:00:00.000Z");
    expect(startOfSaDay(at("2026-12-21T21:59:59Z")).toISOString()).toBe("2026-12-20T22:00:00.000Z");
  });
  it("reads the hour in South Africa", () => {
    expect(saHour(at("2026-12-21T22:00:00Z"))).toBe(0);
    expect(saHour(at("2026-12-22T09:15:00Z"))).toBe(11);
  });
});

describe("salesByDay", () => {
  const now = at("2026-12-22T10:00:00Z");
  it("gives every day, oldest first, with 0 where nothing sold", () => {
    const days = salesByDay(
      [
        { at: at("2026-12-22T08:00:00Z"), goods: 100.1 },
        { at: at("2026-12-21T22:30:00Z"), goods: 50.2 }, // 00:30 today
        { at: at("2026-12-21T21:30:00Z"), goods: 30 }, // 23:30 yesterday
      ],
      now,
      3
    );
    expect(days.map((d) => [d.goods, d.orders, d.today])).toEqual([[0, 0, false], [30, 1, false], [150.3, 2, true]]);
    expect(days[0]?.start).toEqual(windowStart(now, 3));
  });
  it("leaves out sales before the window and after now", () => {
    const days = salesByDay([{ at: at("2026-12-01T10:00:00Z"), goods: 9 }, { at: at("2026-12-22T11:00:00Z"), goods: 9 }], now, 3);
    expect(days.reduce((sum, d) => sum + d.orders, 0)).toBe(0);
  });
});

describe("todayAgainstYesterday", () => {
  it("compares today so far with yesterday up to the same time, not all of yesterday", () => {
    const now = at("2026-12-22T10:00:00Z");
    const rows = ["2026-12-22T09:00:00Z", "2026-12-21T09:00:00Z", "2026-12-21T15:00:00Z", "2026-12-20T09:00:00Z"].map(at);
    expect(todayAgainstYesterday(rows, (r) => r, () => 1, now)).toEqual({ today: 1, yesterday: 1 });
  });
});

describe("soldSoFar", () => {
  const now = at("2026-12-22T08:30:00Z"); // 10:30 in South Africa
  const sales = [
    { at: at("2026-12-22T05:15:00Z"), goods: 100 }, // 07:15 today
    { at: at("2026-12-22T08:10:00Z"), goods: 40.5 }, // 10:10 today
    { at: at("2026-12-21T06:20:00Z"), goods: 70 }, // 08:20 yesterday
    { at: at("2026-12-21T09:00:00Z"), goods: 500 }, // 11:00 yesterday: later than now, so not yet
  ];
  it("adds up both days hour by hour from 06:00 to now", () => {
    const points = soldSoFar(sales, now);
    expect(points.map((p) => saHour(p.at))).toEqual([6, 7, 8, 9, 10, 10]);
    expect(points.map((p) => p.today)).toEqual([0, 0, 100, 100, 100, 140.5]);
    expect(points.map((p) => p.yesterday)).toEqual([0, 0, 0, 70, 70, 70]);
  });
  it("ends on the same two figures as todayAgainstYesterday", () => {
    const last = soldSoFar(sales, now).at(-1);
    expect({ today: last?.today, yesterday: last?.yesterday }).toEqual(todayAgainstYesterday(sales, (s) => s.at, (s) => s.goods, now));
  });
  it("starts earlier when something sold earlier, and always has a line to draw", () => {
    expect(saHour(soldSoFar([{ at: at("2026-12-22T00:10:00Z"), goods: 5 }], now)[0]?.at as Date)).toBe(2);
    expect(soldSoFar([], at("2026-12-21T22:05:00Z"))).toHaveLength(2); // 00:05
    expect(soldSoFar([], at("2026-12-21T22:00:00Z"))).toHaveLength(1); // midnight itself: the page draws no line for one point
  });
});

describe("a long wait", () => {
  const now = at("2026-12-22T10:00:00Z");
  const took = (minutes: number) => ({ createdAt: new Date(now.getTime() - 90 * 60_000), readyAt: new Date(now.getTime() - (90 - minutes) * 60_000) });
  it("is measured against the store's own usual time", () => {
    const usual = usualMinutes([10, 12, 14, 20, 90].map(took));
    expect(usual).toBe(14);
    expect(waitsLong(at("2026-12-22T09:32:00Z"), now, usual)).toBe(false); // 28 min, exactly twice
    expect(waitsLong(at("2026-12-22T09:31:00Z"), now, usual)).toBe(true);
  });
  it("marks nothing when too few orders say what is usual", () => {
    expect(usualMinutes([10, 12, 14, 20].map(took))).toBeNull();
    expect(usualMinutes([...[10, 12, 14, 20].map(took), { createdAt: now, readyAt: null }])).toBeNull();
    expect(waitsLong(at("2026-12-20T09:31:00Z"), now, null)).toBe(false);
  });
});

describe("median, rand and waited", () => {
  it("takes the middle, and says nothing with nothing to measure", () => {
    expect(median([])).toBeNull();
    expect(median([30, 10, 500])).toBe(30);
    expect(median([10, 20])).toBe(15);
  });
  it("writes rands with spaces between thousands", () => {
    expect(rand(5341).replace(/\u00a0/g, " ")).toBe("R 5 341");
    expect(rand(1234567.5, true).replace(/\u00a0/g, " ")).toBe("R 1 234 567.50");
    expect(rand(89, true).replace(/\u00a0/g, " ")).toBe("R 89.00");
  });
  it("says how long an order has waited", () => {
    const now = at("2026-12-22T10:00:00Z");
    expect(waited(at("2026-12-22T09:59:40Z"), now)).toBe("just now");
    expect(waited(at("2026-12-22T09:52:00Z"), now)).toBe("8 min");
    expect(waited(at("2026-12-22T07:55:00Z"), now)).toBe("2 h 5 min");
    expect(waited(at("2026-12-19T10:00:00Z"), now)).toBe("3 days");
  });
});
