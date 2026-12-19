/**
 * A development-only stand-in for Google Maps, so the apps can be tried on phones
 * before there is a Google Cloud project and a Maps key (docs/phone-testing.md).
 *
 * It runs only when NODE_ENV is "development", MAPS_DEV_STANDIN is "true" and no
 * GOOGLE_MAPS_SERVER_KEY is set (`mapsStandinActive` in lib/maps.ts). A deployed
 * build sets NODE_ENV=production, so it never runs there: production still
 * answers 503 without a key, as before.
 *
 * What it does, and what it does not:
 *  - Address search answers from a short list of TEST places around a centre
 *    point (DEV_CENTER, "lat,lng"; Soweto by default, where the seed puts its
 *    demo data). Every name starts with "TEST" so nobody mistakes one for a real
 *    address. Real street search needs the real key.
 *  - Distances are straight-line distance times 1.3, the factor the event price
 *    floor already uses for road distance, and times are that distance at 30 km/h
 *    plus two minutes. They are estimates, good enough to exercise booking,
 *    pricing and dispatch; not good enough to quote a real customer.
 *  - Routes come back without a polyline, so the apps draw a straight line, as
 *    they already do when routing fails.
 *  - Nothing here reaches the network.
 */
import type { Address, AutocompleteSuggestion, EtaResult, LatLng, RouteResult } from "@ride/maps-service";
import { NoResultError } from "@ride/maps-service";

/** Where the seed's demo data is: the demo mall's point in packages/db/prisma/seed.ts. */
export const DEFAULT_DEV_CENTER: LatLng = { lat: -26.265, lng: 27.859 };

const ROAD_FACTOR = 1.3;
/** How close (km) a point must be to a test place to take its name (R2). */
export const STANDIN_NAME_RADIUS_KM = 0.5;
const SPEED_KMH = 30;

/** Places at a bearing (degrees from north) and distance (km) from the centre. */
const PLACES: { id: string; name: string; bearing: number; km: number }[] = [
  { id: "taxi-rank", name: "TEST Taxi Rank", bearing: 0, km: 1.2 },
  { id: "complex", name: "TEST Shopping Complex", bearing: 45, km: 0.4 },
  { id: "clinic", name: "TEST Clinic", bearing: 90, km: 2.1 },
  { id: "school", name: "TEST High School", bearing: 135, km: 1.6 },
  { id: "stadium", name: "TEST Stadium", bearing: 180, km: 3.4 },
  { id: "church", name: "TEST Church", bearing: 225, km: 0.9 },
  { id: "station", name: "TEST Train Station", bearing: 270, km: 4.8 },
  { id: "market", name: "TEST Market", bearing: 315, km: 2.7 },
  { id: "home-a", name: "TEST Home A", bearing: 20, km: 5.5 },
  { id: "home-b", name: "TEST Home B", bearing: 200, km: 7.9 },
  { id: "resort", name: "TEST Resort (events)", bearing: 110, km: 11.5 },
];

export function devCenter(env: Record<string, string | undefined> = process.env): LatLng {
  const raw = env.DEV_CENTER?.trim();
  if (!raw) return DEFAULT_DEV_CENTER;
  const [lat, lng] = raw.split(",").map((s) => Number(s.trim()));
  // South Africa only, like every other coordinate check in this API.
  if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= -35.5 && lat <= -21.5 && lng >= 15.5 && lng <= 33.5) {
    return { lat, lng };
  }
  return DEFAULT_DEV_CENTER;
}

/** The point `km` away on `bearing`, on a sphere; plenty for a few kilometres. */
export function offset(from: LatLng, bearing: number, km: number): LatLng {
  const R = 6371;
  const d = km / R;
  const b = (bearing * Math.PI) / 180;
  const lat1 = (from.lat * Math.PI) / 180;
  const lng1 = (from.lng * Math.PI) / 180;
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(b));
  const lng2 = lng1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat2));
  return { lat: Number(((lat2 * 180) / Math.PI).toFixed(6)), lng: Number(((lng2 * 180) / Math.PI).toFixed(6)) };
}

export function straightKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function testPlaces(center: LatLng = devCenter()): (Address & { id: string; name: string })[] {
  return PLACES.map((p) => {
    const point = offset(center, p.bearing, p.km);
    return { id: `standin:${p.id}`, name: p.name, ...point, formatted: `${p.name} (development stand-in)` };
  });
}

export function standinEta(origin: LatLng, destination: LatLng): EtaResult {
  const distanceKm = Number((straightKm(origin, destination) * ROAD_FACTOR).toFixed(2));
  const durationMinutes = Math.max(1, Math.round((distanceKm / SPEED_KMH) * 60 + 2));
  return { distanceKm, durationMinutes };
}

/** Same signatures as @ride/maps-service; the config argument is ignored. */
export const standinMaps = {
  async getETA(_config: unknown, origin: LatLng, destination: LatLng): Promise<EtaResult> {
    return standinEta(origin, destination);
  },

  async getRoute(_config: unknown, origin: LatLng, destination: LatLng): Promise<RouteResult> {
    return { ...standinEta(origin, destination), polyline: null };
  },

  /** Words in the query match place names; a query that matches none lists them all, so a tester can always pick one. */
  async placesAutocomplete(_config: unknown, input: string): Promise<AutocompleteSuggestion[]> {
    const words = input.toLowerCase().split(/\s+/).filter((w) => w.length > 1 && w !== "test");
    const places = testPlaces();
    const hits = words.length ? places.filter((p) => words.some((w) => p.name.toLowerCase().includes(w))) : places;
    return (hits.length ? hits : places).slice(0, 8).map((p) => ({
      placeId: p.id,
      text: p.formatted,
      mainText: p.name,
      secondaryText: "Development stand-in, not a real address",
    }));
  },

  async getPlaceCoordinates(_config: unknown, placeId: string): Promise<Address> {
    const place = testPlaces().find((p) => p.id === placeId);
    if (!place) throw new NoResultError("Unknown stand-in place");
    return { lat: place.lat, lng: place.lng, formatted: place.formatted };
  },

  /**
   * The nearest test place within half a kilometre names the point; farther from
   * all of them there is no name, as on an unlabelled street, and the caller
   * keeps the point (R2).
   */
  async reverseGeocode(_config: unknown, point: LatLng): Promise<Address> {
    const nearest = testPlaces()
      .map((p) => ({ p, km: straightKm(point, p) }))
      .sort((a, b) => a.km - b.km)[0];
    if (!nearest || nearest.km > STANDIN_NAME_RADIUS_KM) throw new NoResultError("No stand-in place near this point");
    return { lat: point.lat, lng: point.lng, formatted: `Near ${nearest.p.formatted}` };
  },

  /** A typed address is matched against the test places; anything else resolves to the centre, labelled as such. */
  async geocodeAddress(_config: unknown, address: string): Promise<Address> {
    const query = address.toLowerCase();
    const place = testPlaces().find((p) => query.includes(p.name.toLowerCase().replace(/^test /, "")));
    if (place) return { lat: place.lat, lng: place.lng, formatted: place.formatted };
    const center = devCenter();
    return { ...center, formatted: `${address.trim()} (placed at the development centre)` };
  },
};
