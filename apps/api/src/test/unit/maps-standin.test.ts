import { describe, expect, it } from "@jest/globals";
import { mapsStandinActive } from "@/lib/maps";
import { DEFAULT_DEV_CENTER, devCenter, offset, standinEta, standinMaps, straightKm, testPlaces } from "@/lib/maps-standin";

/** The development Maps stand-in for phone testing (docs/phone-testing.md). No test here reaches the network. */

describe("when the stand-in answers", () => {
  it("only in development, only when asked, and never over a real key", () => {
    expect(mapsStandinActive({ NODE_ENV: "development", MAPS_DEV_STANDIN: "true" })).toBe(true);
    expect(mapsStandinActive({ NODE_ENV: "production", MAPS_DEV_STANDIN: "true" })).toBe(false);
    expect(mapsStandinActive({ NODE_ENV: "test", MAPS_DEV_STANDIN: "true" })).toBe(false);
    expect(mapsStandinActive({ NODE_ENV: "development" })).toBe(false);
    expect(mapsStandinActive({ NODE_ENV: "development", MAPS_DEV_STANDIN: "true", GOOGLE_MAPS_SERVER_KEY: "real-key" })).toBe(false);
  });
});

describe("the stand-in's places", () => {
  it("sit around the centre, are all labelled TEST, and never pass for a real address", () => {
    const center = { lat: -25.6, lng: 28.0 };
    const places = testPlaces(center);
    expect(places.length).toBeGreaterThan(5);
    for (const p of places) {
      expect(p.name.startsWith("TEST ")).toBe(true);
      expect(p.formatted).toContain("development stand-in");
      expect(straightKm(center, p)).toBeLessThan(15);
    }
  });

  it("reads the centre from DEV_CENTER, and falls back for anything outside South Africa", () => {
    expect(devCenter({ DEV_CENTER: "-25.6, 28.0" })).toEqual({ lat: -25.6, lng: 28.0 });
    expect(devCenter({})).toEqual(DEFAULT_DEV_CENTER);
    expect(devCenter({ DEV_CENTER: "51.5,-0.12" })).toEqual(DEFAULT_DEV_CENTER);
    expect(devCenter({ DEV_CENTER: "nonsense" })).toEqual(DEFAULT_DEV_CENTER);
  });

  it("places a point the asked distance away", () => {
    const p = offset(DEFAULT_DEV_CENTER, 90, 5);
    expect(straightKm(DEFAULT_DEV_CENTER, p)).toBeCloseTo(5, 1);
  });

  it("matches a search by word, and lists every place when nothing matches, so a tester can always pick", async () => {
    const clinic = await standinMaps.placesAutocomplete({}, "clinic");
    expect(clinic.map((s) => s.mainText)).toEqual(["TEST Clinic"]);
    const anything = await standinMaps.placesAutocomplete({}, "Vilakazi Street");
    expect(anything.length).toBeGreaterThan(1);
    expect(anything.every((s) => s.secondaryText.includes("not a real address"))).toBe(true);
  });

  it("resolves a suggestion to its coordinates, and refuses an id it did not give", async () => {
    const [first] = await standinMaps.placesAutocomplete({}, "taxi");
    const place = await standinMaps.getPlaceCoordinates({}, first.placeId);
    expect(place.formatted).toContain("TEST Taxi Rank");
    await expect(standinMaps.getPlaceCoordinates({}, "ChIJ-real-google-id")).rejects.toThrow();
  });
});

describe("the stand-in's distances", () => {
  it("are straight-line times 1.3, at 30 km/h plus two minutes", () => {
    const a = DEFAULT_DEV_CENTER;
    const b = offset(a, 0, 10);
    const eta = standinEta(a, b);
    expect(eta.distanceKm).toBeCloseTo(13, 0);
    expect(eta.durationMinutes).toBe(Math.round((eta.distanceKm / 30) * 60 + 2));
  });

  it("route with no polyline, so the apps draw a straight line", async () => {
    const route = await standinMaps.getRoute({}, DEFAULT_DEV_CENTER, offset(DEFAULT_DEV_CENTER, 45, 3));
    expect(route.polyline).toBeNull();
    expect(route.distanceKm).toBeGreaterThan(3);
  });
});

describe("naming the phone's position (R2)", () => {
  it("names a point near a test place after it, labelled as the stand-in", async () => {
    const taxiRank = testPlaces().find((p) => p.id === "standin:taxi-rank")!;
    const near = offset(taxiRank, 90, 0.1);
    const named = await standinMaps.reverseGeocode({}, near);
    expect(named.formatted).toContain("TEST Taxi Rank");
    expect(named.formatted).toContain("development stand-in");
    // The point stays the phone's, not the place's.
    expect(named).toMatchObject({ lat: near.lat, lng: near.lng });
  });

  it("has no name for a point far from every test place, as on an unlabelled street", async () => {
    const nowhere = offset(DEFAULT_DEV_CENTER, 160, 9);
    await expect(standinMaps.reverseGeocode({}, nowhere)).rejects.toThrow("No stand-in place");
  });
});
