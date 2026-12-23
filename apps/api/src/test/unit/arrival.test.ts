import { beforeEach, describe, it, expect } from "@jest/globals";
import { ETA_LOOKUP_INTERVAL_MS, __resetArrivalNotifications, claimEtaLookup, haversineKm, rememberEta, stillFar } from "@/lib/arrival";

/**
 * The straight-line filter is a cost control, not a UX nicety: it decides whether a
 * billable Route Matrix call happens on a given driver location ping. Drivers report
 * position every few seconds, so getting this wrong means thousands of charged calls
 * per ride instead of a handful.
 */

const JOHANNESBURG = { lat: -26.2041, lng: 28.0473 };
const SOWETO = { lat: -26.2382, lng: 27.9089 };
const POLOKWANE = { lat: -23.9045, lng: 29.4689 };

describe("haversineKm", () => {
  it("returns zero for the same point", () => {
    expect(haversineKm(JOHANNESBURG, JOHANNESBURG)).toBe(0);
  });

  it("measures Johannesburg to Soweto at roughly 14 km", () => {
    // Real great-circle distance is about 14.2 km.
    const d = haversineKm(JOHANNESBURG, SOWETO);
    expect(d).toBeGreaterThan(13);
    expect(d).toBeLessThan(16);
  });

  it("measures Johannesburg to Polokwane at roughly 293 km", () => {
    // Great-circle, not road distance — the N1 route is nearer 320 km.
    const d = haversineKm(JOHANNESBURG, POLOKWANE);
    expect(d).toBeGreaterThan(285);
    expect(d).toBeLessThan(300);
  });

  it("is symmetric", () => {
    expect(haversineKm(JOHANNESBURG, SOWETO)).toBeCloseTo(haversineKm(SOWETO, JOHANNESBURG), 6);
  });

  it("puts a driver a few streets away inside the 3 km prefilter", () => {
    // ~500 m north of the pickup point.
    const nearby = { lat: JOHANNESBURG.lat + 0.0045, lng: JOHANNESBURG.lng };
    expect(haversineKm(nearby, JOHANNESBURG)).toBeLessThan(3);
  });

  it("puts a driver in the next township outside it, so no billable call is made", () => {
    expect(haversineKm(SOWETO, JOHANNESBURG)).toBeGreaterThan(3);
  });
});

describe("claimEtaLookup (threat model RD-13)", () => {
  it("allows one billable lookup per ride per interval, and the next once it has passed", () => {
    __resetArrivalNotifications();
    const t = 5_000_000;

    expect(claimEtaLookup("ride_a", t)).toBe(true);
    expect(claimEtaLookup("ride_a", t + 15_000)).toBe(false);
    expect(claimEtaLookup("ride_a", t + ETA_LOOKUP_INTERVAL_MS - 1)).toBe(false);
    expect(claimEtaLookup("ride_a", t + ETA_LOOKUP_INTERVAL_MS)).toBe(true);
  });

  it("throttles each ride on its own", () => {
    __resetArrivalNotifications();

    expect(claimEtaLookup("ride_b", 1_000)).toBe(true);
    expect(claimEtaLookup("ride_c", 1_001)).toBe(true);
    expect(claimEtaLookup("ride_b", 1_002)).toBe(false);
  });
});

describe("stillFar (threat model RD-13)", () => {
  beforeEach(() => __resetArrivalNotifications());

  it("asks when nothing is known yet, or when the last lookup gave no answer", () => {
    expect(stillFar("ride_d", 2.9)).toBe(false);
    claimEtaLookup("ride_d", 1_000);
    expect(stillFar("ride_d", 2.9)).toBe(false);
  });

  it("does not ask again for a parked driver, and does once the driver has come closer", () => {
    claimEtaLookup("ride_e", 1_000);
    rememberEta("ride_e", 12, 3);

    expect(stillFar("ride_e", 3)).toBe(true);
    expect(stillFar("ride_e", 1.5)).toBe(true); // about 6 minutes
    expect(stillFar("ride_e", 0.75)).toBe(false); // about 3 minutes
  });

  it("asks when the last answer was from the pickup itself", () => {
    claimEtaLookup("ride_f", 1_000);
    rememberEta("ride_f", 5, 0);
    expect(stillFar("ride_f", 1)).toBe(false);
  });
});
