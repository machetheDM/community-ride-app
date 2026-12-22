import { describe, expect, it } from "@jest/globals";
import { metresBetween, pointLabel, SAME_PLACE_METRES } from "../../../../customer-app/lib/place";
import { pinnedPointLabel } from "@/lib/maps";

const AT = { lat: -26.2041, lng: 28.0473 };

describe("the delivery pin", () => {
  it("measures a move in metres", () => {
    expect(metresBetween(AT, AT)).toBe(0);
    expect(metresBetween(AT, { lat: AT.lat + 0.001, lng: AT.lng })).toBeCloseTo(111.2, 0);
    // A degree of longitude is shorter here than at the equator.
    expect(metresBetween(AT, { lat: AT.lat, lng: AT.lng + 0.001 })).toBeCloseTo(99.8, 0);
  });

  it("calls finding the gate the same place, and the next street another", () => {
    expect(metresBetween(AT, { lat: AT.lat + 0.0003, lng: AT.lng })).toBeLessThan(SAME_PLACE_METRES);
    expect(metresBetween(AT, { lat: AT.lat + 0.001, lng: AT.lng })).toBeGreaterThan(SAME_PLACE_METRES);
  });

  it("names an unnamed point as the server does", () => {
    expect(pointLabel(AT)).toBe(pinnedPointLabel(AT));
  });
});
