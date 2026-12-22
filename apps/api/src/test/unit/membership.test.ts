import { describe, it, expect } from "@jest/globals";
import {
  addMonths,
  adminFeeFor,
  adminFeeOutstanding,
  freeMonthsUsed,
  joiningFeeOutstanding,
  joiningRefusal,
  lastCompleteMonth,
  monthKey,
  monthRange,
  monthsBetween,
  offerText,
  promotionRunning,
  rand,
  runningPromotion,
  scheduleInForce,
  termsForNewMember,
} from "@ride/db/membership";
import {
  activityDrops,
  busiestAreas,
  busiestHours,
  periodStart,
  revenueSplit,
  rideGross,
  sectionOf,
  saHour,
  summariseJobs,
  type Job,
} from "@ride/db/owner";

/** Membership fees and the owner's dashboard (backlog R6, ADR 0015). */

const plan = { id: "plan", joiningFee: 300, adminFeeMonthly: 150, effectiveFrom: new Date("2026-12-19T00:00:00Z") };
const launch = {
  id: "launch",
  name: "Launch offer",
  joiningFee: 150,
  freeAdminMonths: 3,
  startsAt: new Date("2027-01-01T00:00:00+02:00"),
  endsAt: new Date("2027-04-01T00:00:00+02:00"),
};

describe("months, in South African time", () => {
  it("puts 23:30 on 31 January UTC in February in South Africa", () => {
    expect(monthKey(new Date("2027-01-31T22:30:00Z"))).toBe("2027-02");
    expect(monthKey(new Date("2027-01-31T21:59:00Z"))).toBe("2027-01");
  });

  it("moves across years both ways", () => {
    expect(addMonths("2026-11", 3)).toBe("2027-02");
    expect(addMonths("2027-01", -1)).toBe("2026-12");
    expect(monthsBetween("2026-11", "2027-02")).toBe(4);
    expect(monthsBetween("2027-02", "2026-11")).toBe(0);
  });

  it("starts and ends a month at South African midnight", () => {
    const { start, end } = monthRange("2027-02");
    expect(start.toISOString()).toBe("2027-01-31T22:00:00.000Z");
    expect(end.toISOString()).toBe("2027-02-28T22:00:00.000Z");
  });

  it("bills the last month that has ended", () => {
    expect(lastCompleteMonth(new Date("2027-03-01T08:00:00+02:00"))).toBe("2027-02");
  });
});

describe("the terms a new member gets", () => {
  it("pays the normal R300 and owes the fee from the month they join, with no offer", () => {
    const terms = termsForNewMember(plan, null, new Date("2026-12-20T10:00:00+02:00"));
    expect(terms).toEqual({
      feeScheduleId: "plan",
      promotionId: null,
      normalJoiningFee: 300,
      joiningFee: 300,
      freeAdminMonths: 0,
      adminFeeFromMonth: "2026-12",
    });
  });

  it("pays R150 and has three months free while the launch offer runs", () => {
    const terms = termsForNewMember(plan, launch, new Date("2027-01-15T10:00:00+02:00"));
    expect(terms).toMatchObject({ promotionId: "launch", joiningFee: 150, normalJoiningFee: 300, freeAdminMonths: 3, adminFeeFromMonth: "2027-04" });
  });

  it("does not apply an offer that has ended, or not started", () => {
    expect(termsForNewMember(plan, launch, new Date("2027-04-01T00:00:00+02:00")).joiningFee).toBe(300);
    expect(termsForNewMember(plan, launch, new Date("2026-12-31T23:59:00+02:00")).promotionId).toBeNull();
  });

  it("never lets an offer raise the joining fee", () => {
    expect(termsForNewMember(plan, { ...launch, joiningFee: 400 }, new Date("2027-02-01T10:00:00+02:00")).joiningFee).toBe(300);
  });

  it("runs from its start up to, not including, its end", () => {
    expect(promotionRunning(launch, launch.startsAt)).toBe(true);
    expect(promotionRunning(launch, launch.endsAt)).toBe(false);
  });

  it("gives the better deal when two offers overlap", () => {
    const other = { ...launch, id: "other", joiningFee: 100 };
    expect(runningPromotion([launch, other], new Date("2027-02-01T00:00:00Z"))?.id).toBe("other");
  });

  it("uses the newest plan whose start has passed", () => {
    const later = { ...plan, id: "later", joiningFee: 350, effectiveFrom: new Date("2027-06-01T00:00:00Z") };
    expect(scheduleInForce([plan, later], new Date("2027-05-01T00:00:00Z"))?.id).toBe("plan");
    expect(scheduleInForce([plan, later], new Date("2027-06-02T00:00:00Z"))?.id).toBe("later");
    expect(scheduleInForce([later], new Date("2027-05-01T00:00:00Z"))).toBeNull();
  });
});

describe("the offer as the screens show it", () => {
  it('reads "R300, now R150" and "3 months free" from the values', () => {
    expect(offerText(plan, launch)).toEqual({ joining: "R300, now R150", adminFee: "3 months free", adminFeeMonthly: "R150 a month" });
  });

  it("shows the normal fee alone with no offer", () => {
    expect(offerText(plan, null)).toEqual({ joining: "R300", adminFee: null, adminFeeMonthly: "R150 a month" });
  });

  it("says one month, not one months, and shows cents only when there are some", () => {
    expect(offerText(plan, { joiningFee: 300, freeAdminMonths: 1 }).adminFee).toBe("1 month free");
    expect(offerText(plan, { joiningFee: 300, freeAdminMonths: 1 }).joining).toBe("R300");
    expect(rand(12.5)).toBe("R12.50");
  });
});

describe("what a member owes on each fee", () => {
  const entries = [
    { kind: "JOINING_FEE_DUE", amount: "150.00" },
    { kind: "JOINING_FEE_PAID", amount: "100.00" },
    { kind: "ADMIN_FEE_DUE", amount: "150.00" },
    { kind: "ADMIN_FEE_PAID", amount: "150.00" },
    { kind: "FEE_DUE", amount: "40.00" },
  ];

  it("keeps the joining fee and the administration fee apart", () => {
    expect(joiningFeeOutstanding(entries)).toBe(50);
    expect(adminFeeOutstanding(entries)).toBe(0);
  });

  it("keeps a member offline until the joining fee is paid, and says how much", () => {
    expect(joiningRefusal(50)).toContain("R50.00");
    expect(joiningRefusal(0)).toBeNull();
  });
});

describe("the monthly administration fee", () => {
  const member = { adminFeeFromMonth: "2027-04" };

  it("raises nothing in a free month, or in a month the member did not work", () => {
    expect(adminFeeFor(member, "2027-03", true, 150)).toBe(0);
    expect(adminFeeFor(member, "2027-04", false, 150)).toBe(0);
    expect(adminFeeFor(member, "2027-04", true, 150)).toBe(150);
  });

  it("counts a free month as used only when the member worked in it", () => {
    const used = freeMonthsUsed({ joinMonth: "2027-01", adminFeeFromMonth: "2027-04" }, new Set(["2027-01", "2027-03", "2027-04"]), "2027-06");
    expect(used).toEqual(["2027-01", "2027-03"]);
  });

  it("counts no free month that has not happened yet", () => {
    expect(freeMonthsUsed({ joinMonth: "2027-01", adminFeeFromMonth: "2027-04" }, new Set(["2027-01", "2027-02"]), "2027-01")).toEqual(["2027-01"]);
  });
});

describe("the owner's dashboard", () => {
  const now = new Date("2027-02-17T10:00:00+02:00"); // a Wednesday

  it("starts the day, the week (on Monday) and the month at South African midnight", () => {
    expect(periodStart("day", now).toISOString()).toBe("2027-02-16T22:00:00.000Z");
    expect(periodStart("week", now).toISOString()).toBe("2027-02-14T22:00:00.000Z");
    expect(periodStart("month", now).toISOString()).toBe("2027-01-31T22:00:00.000Z");
  });

  it("takes a ride's gross after the group discount, as the fee was taken", () => {
    expect(rideGross(100, 30)).toBe(70);
    expect(rideGross(33.33, 0)).toBe(33.33);
    expect(rideGross(-5, 0)).toBe(0);
  });

  it("splits each lane into our cut and the member's share, from the fee each job wrote", () => {
    const jobs: Job[] = [
      { id: "r1", lane: "RIDE", memberUserId: "sipho", gross: 70, completedAt: now, startedAt: new Date("2027-02-17T09:00:00+02:00") },
      { id: "r2", lane: "RIDE", memberUserId: "sipho", gross: 50, completedAt: now, startedAt: new Date("2027-02-16T22:30:00+02:00") },
      { id: "d1", lane: "DELIVERY", memberUserId: "thandi", gross: 21.6, completedAt: now },
    ];
    const fees = new Map([
      ["RIDE:r1", 21],
      ["RIDE:r2", 15],
      ["DELIVERY:d1", 6.48],
    ]);
    const { lanes, sections, members, total } = summariseJobs(jobs, fees);
    expect(lanes.RIDE).toEqual({ jobs: 2, gross: 120, ourFees: 36, toMembers: 84 });
    expect(sections.RIDE_DAY).toEqual({ jobs: 1, gross: 70, ourFees: 21, toMembers: 49 });
    expect(sections.RIDE_NIGHT).toEqual({ jobs: 1, gross: 50, ourFees: 15, toMembers: 35 });
    expect(sections.DELIVERY.jobs).toBe(1);
    expect(lanes.GROUP_TRIP.jobs).toBe(0);
    expect(members.get("thandi")).toMatchObject({ jobs: 1, ourFees: 6.48, toMembers: 15.12 });
    expect(total).toEqual({ jobs: 3, gross: 141.6, ourFees: 42.48, toMembers: 99.12 });
  });

  it("puts errands in sections of their own, by whose fee it is", () => {
    const jobs: Job[] = [
      { id: "e1", lane: "ERRAND", errandKind: "SHOPPER", memberUserId: "lerato", gross: 14, completedAt: now },
      { id: "e2", lane: "ERRAND", errandKind: "PHARMACY", memberUserId: "pharmacy", gross: 10, completedAt: now },
    ];
    const { lanes, sections, total } = summariseJobs(jobs, new Map([["ERRAND:e1", 4.2], ["ERRAND:e2", 3]]));
    expect(sections.ERRAND_SHOPPING).toEqual({ jobs: 1, gross: 14, ourFees: 4.2, toMembers: 9.8 });
    expect(sections.ERRAND_PHARMACY).toEqual({ jobs: 1, gross: 10, ourFees: 3, toMembers: 7 });
    expect(lanes.ERRAND.ourFees).toBe(7.2);
    expect(total.jobs).toBe(2);
  });

  it("splits our share into 5 points of running costs and 25 of profit, adding up to the cent", () => {
    expect(revenueSplit(30)).toEqual({ reserve: 5, profit: 25 });
    expect(revenueSplit(21)).toEqual({ reserve: 3.5, profit: 17.5 });
    const odd = revenueSplit(6.48);
    expect(odd).toEqual({ reserve: 1.08, profit: 5.4 });
    expect(Math.round((odd.reserve + odd.profit) * 100)).toBe(648);
    expect(revenueSplit(0.01).reserve + revenueSplit(0.01).profit).toBeCloseTo(0.01);
  });

  it("puts a ride in day or night by when it started, in South African time, and never guesses a missing start", () => {
    const ride = (iso: string | null) => ({ lane: "RIDE" as const, startedAt: iso ? new Date(iso) : null });
    expect(sectionOf(ride("2027-02-17T05:59:00+02:00"))).toBe("RIDE_NIGHT");
    expect(sectionOf(ride("2027-02-17T06:00:00+02:00"))).toBe("RIDE_DAY");
    expect(sectionOf(ride("2027-02-17T19:29:00+02:00"))).toBe("RIDE_DAY");
    expect(sectionOf(ride("2027-02-17T17:30:00Z"))).toBe("RIDE_NIGHT"); // 19:30 in South Africa
    expect(sectionOf(ride(null))).toBe("RIDE_UNTIMED");
    expect(sectionOf({ lane: "DELIVERY", startedAt: null })).toBe("DELIVERY");
  });

  it("counts busy hours in South African time and leaves out hours under three", () => {
    const at = (iso: string) => new Date(iso);
    const times = [at("2027-02-01T05:10:00Z"), at("2027-02-02T05:40:00Z"), at("2027-02-03T05:05:00Z"), at("2027-02-03T09:00:00Z")];
    expect(saHour(times[0])).toBe(7);
    expect(busiestHours(times)).toEqual([{ key: 7, count: 3 }]);
  });

  it("names an area by a square of about 1 km and never shows one under three", () => {
    const points = [
      { lat: -25.1234, lng: 29.0412 },
      { lat: -25.1201, lng: 29.0399 },
      { lat: -25.1249, lng: 29.0449 },
      { lat: -25.5, lng: 29.5 },
    ];
    expect(busiestAreas(points)).toEqual([{ key: "-25.12, 29.04", count: 3 }]);
  });

  it("names a member whose jobs fell by half, and not one who simply started", () => {
    const day = 24 * 60 * 60_000;
    const job = (who: string, daysAgo: number) => ({ memberUserId: who, completedAt: new Date(now.getTime() - daysAgo * day) });
    const jobs = [
      ...[30, 32, 35, 40, 45, 50].map((d) => job("slowing", d)),
      job("slowing", 3),
      ...[2, 3, 4].map((d) => job("new", d)),
      ...[30, 31, 32, 33].map((d) => job("steady", d)),
      ...[1, 2, 3].map((d) => job("steady", d)),
    ];
    expect(activityDrops(jobs, now)).toEqual([{ userId: "slowing", earlier: 6, recent: 1 }]);
  });
});
