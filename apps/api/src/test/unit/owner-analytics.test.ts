import { describe, expect, it } from "@jest/globals";
import {
  areaOf, areaTable, cohorts, hourGrid, onRoadGrid, orderOutcome, reasons, rideOutcome, saSlot, sharePerRequest, shiftAdvice, timeOf, TIMES, worstTime,
  type Demand, type Outcome,
} from "@ride/db/analytics";

/** The counting behind the owner's analytics page. South African times are written with +02:00. */

const at = (s: string) => new Date(`${s}+02:00`);
const NOW = at("2026-12-28T12:00:00");
let n = 0;
const ask = (when: string, outcome: Outcome = "DONE", lat = -26.2, lng = 28.04): Demand => ({ id: `d${n++}`, at: at(when), lat, lng, outcome });
const many = (count: number, d: () => Demand) => Array.from({ length: count }, d);

describe("why a request did not become a trip", () => {
  const ride = { status: "CANCELLED", createdAt: at("2026-12-28T11:00:00"), acceptedAt: at("2026-12-28T11:02:00"), cancelledBy: "CUSTOMER" as string | null };

  it("a ride: who cancelled it, or nobody took it", () => {
    expect(rideOutcome({ ...ride, status: "COMPLETED" }, NOW)).toBe("DONE");
    expect(rideOutcome(ride, NOW)).toBe("CUSTOMER");
    expect(rideOutcome({ ...ride, cancelledBy: "DRIVER" }, NOW)).toBe("MEMBER");
    expect(rideOutcome({ ...ride, cancelledBy: null }, NOW)).toBe("TEAM");
    expect(rideOutcome({ ...ride, acceptedAt: null }, NOW)).toBe("NOBODY");
    expect(rideOutcome({ ...ride, status: "REQUESTED", acceptedAt: null }, NOW)).toBe("NOBODY");
    expect(rideOutcome({ ...ride, status: "REQUESTED", acceptedAt: null, createdAt: at("2026-12-28T11:50:00") }, NOW)).toBe("OPEN");
    expect(rideOutcome({ ...ride, status: "IN_PROGRESS" }, NOW)).toBe("OPEN");
  });

  it("an order: the shop's no is not a missing rider", () => {
    const order = { status: "CANCELLED", createdAt: at("2026-12-28T10:00:00"), confirmedAt: null as Date | null, cancelledAt: at("2026-12-28T11:30:00"), cancelledBy: "MERCHANT" as string | null, assignedAt: null as Date | null };
    expect(orderOutcome(order, NOW)).toBe("STORE");
    expect(orderOutcome({ ...order, cancelledBy: "CUSTOMER" }, NOW)).toBe("CUSTOMER");
    // Accepted by the shop, then an hour and more with no rider.
    expect(orderOutcome({ ...order, confirmedAt: at("2026-12-28T10:05:00"), cancelledBy: "CUSTOMER" }, NOW)).toBe("NOBODY");
    // Cancelled five minutes after the shop accepted: nobody had time to come.
    expect(orderOutcome({ ...order, confirmedAt: at("2026-12-28T11:25:00"), cancelledBy: "CUSTOMER" }, NOW)).toBe("CUSTOMER");
    expect(orderOutcome({ ...order, status: "PENDING", cancelledAt: null, cancelledBy: null }, NOW)).toBe("STORE");
    expect(orderOutcome({ ...order, status: "PREPARING", confirmedAt: at("2026-12-28T11:50:00"), cancelledAt: null, cancelledBy: null }, NOW)).toBe("OPEN");
    expect(orderOutcome({ ...order, status: "OUT_FOR_DELIVERY", confirmedAt: at("2026-12-28T10:05:00"), assignedAt: at("2026-12-28T10:20:00"), cancelledAt: null }, NOW)).toBe("OPEN");
  });
});

describe("the hours of the week", () => {
  it("are South African ones, from Monday", () => {
    expect(saSlot(at("2026-12-28T00:30:00"))).toEqual({ weekday: 0, hour: 0 }); // still Sunday in UTC
    expect(saSlot(at("2026-12-27T23:59:00"))).toEqual({ weekday: 6, hour: 23 });
  });

  it("put every hour in exactly one named time", () => {
    const seen = new Set<string>();
    for (let h = 0; h < 168; h++) seen.add(timeOf(new Date(NOW.getTime() + h * 3_600_000)));
    expect([...seen].sort()).toEqual(TIMES.map((t) => t.key).sort());
    expect(timeOf(at("2026-12-25T17:00:00"))).toBe("FRIDAY_EVENING");
    expect(timeOf(at("2026-12-25T16:59:00"))).toBe("WEEKDAY");
    expect(timeOf(at("2026-12-26T22:59:00"))).toBe("SATURDAY_EVENING");
    expect(timeOf(at("2026-12-26T23:00:00"))).toBe("NIGHT");
  });

  it("name the worst time only when it lost three or more", () => {
    const two = many(2, () => ask("2026-12-25T18:00:00", "NOBODY"));
    expect(worstTime([...two, ...many(40, () => ask("2026-12-22T10:00:00"))])).toBeNull();
    expect(worstTime([...two, ask("2026-12-18T19:00:00", "NOBODY"), ask("2026-12-18T19:00:00")])).toEqual({ key: "FRIDAY_EVENING", requests: 4, unanswered: 3 });
  });
});

describe("what to do about it", () => {
  it("asks for one more person per six lost requests a week, rounded up, and nothing under one a week", () => {
    const grid = hourGrid([
      ...many(56, () => ask("2026-12-25T18:00:00", "NOBODY")), // 7 a Friday over 8 weeks
      ...many(8, () => ask("2026-12-26T19:00:00", "NOBODY")),
      ...many(7, () => ask("2026-12-22T08:00:00", "NOBODY")),
    ]);
    expect(shiftAdvice(grid, 8)).toEqual([
      { weekday: 4, shift: "17:00 to 23:00", lostPerWeek: 7, more: 2 },
      { weekday: 5, shift: "17:00 to 23:00", lostPerWeek: 1, more: 1 },
    ]);
  });
});

describe("areas", () => {
  const places = [{ name: "Test Mall", lat: -26.2, lng: 28.04 }, { name: "Demo Station", lat: -26.21, lng: 28.05 }];

  it("take the nearest landmark, and none far away", () => {
    expect(areaOf({ lat: -26.201, lng: 28.041 }, places)).toBe("Test Mall");
    expect(areaOf({ lat: -26.209, lng: 28.049 }, places)).toBe("Demo Station");
    expect(areaOf({ lat: -26.3, lng: 28.04 }, places)).toBeNull();
  });

  it("leave out an area with fewer than three requests, which could be one home", () => {
    const rows = areaTable([...many(3, () => ask("2026-12-25T18:00:00", "NOBODY")), ...many(2, () => ask("2026-12-25T18:00:00", "DONE", -26.3))], places);
    expect(rows.map((r) => r.area)).toEqual(["Test Mall"]);
    expect(rows[0]).toMatchObject({ requests: 3, unanswered: 3, times: { FRIDAY_EVENING: { requests: 3, unanswered: 3 }, SUNDAY: { requests: 0 } } });
  });
});

describe("reasons and returning customers", () => {
  it("count what did not become a trip, not what is still under way", () => {
    expect(reasons([ask("2026-12-25T18:00:00"), ask("2026-12-25T18:00:00", "OPEN"), ask("2026-12-25T18:00:00", "CUSTOMER"), ...many(2, () => ask("2026-12-25T18:00:00", "NOBODY"))])).toEqual([
      { outcome: "NOBODY", count: 2 },
      { outcome: "CUSTOMER", count: 1 },
    ]);
  });

  it("follow a month's new customers, without the month that is not over", () => {
    const rows = [
      { first: "2026-10", month: "2026-10", people: 20 }, { first: "2026-10", month: "2026-11", people: 11 }, { first: "2026-10", month: "2026-12", people: 3 },
      { first: "2026-11", month: "2026-11", people: 9 }, { first: "2026-12", month: "2026-12", people: 30 },
    ];
    expect(cohorts(rows, "2026-12")).toEqual([
      { month: "2026-10", people: 20, back: [55] },
      { month: "2026-11", people: 9, back: null },
    ]);
    expect(cohorts([{ first: "2025-12", month: "2025-12", people: 10 }], "2026-03")[0]).toEqual({ month: "2025-12", people: 10, back: [0, 0] });
  });
});

describe("people on the road", () => {
  const day = (h: string) => at(`2026-12-21T${h}:00`); // a Monday

  it("average over the hours that passed, and count a person once", () => {
    const grid = onRoadGrid(
      [
        { userId: "a", from: day("08:00"), to: day("10:00") },
        { userId: "a", from: day("09:30"), to: day("10:30") }, // on a job while online
        { userId: "b", from: day("09:00"), to: day("09:30") },
      ],
      day("00:00"),
      new Date(day("00:00").getTime() + 14 * 86_400_000)
    );
    // Two Mondays passed; the second had nobody.
    expect([8, 9, 10, 11].map((h) => grid[0]![h])).toEqual([0.5, 0.75, 0.25, 0]);
  });
});

describe("what a request brings", () => {
  it("is worked out per week, cancellations included", () => {
    const [a, b, c] = [ask("2026-12-27T10:00:00"), ask("2026-12-27T11:00:00", "NOBODY"), ask("2026-12-15T10:00:00")];
    expect(sharePerRequest([a!, b!, c!], new Map([[a!.id, 15], [c!.id, 20]]), NOW)).toEqual([7.5, 20]);
  });
});
