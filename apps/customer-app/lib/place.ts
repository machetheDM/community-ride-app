/** Small sums about a point on the map. Pure, so the API's test suite checks them. */
interface Point {
  lat: number;
  lng: number;
}

/** Moving the pin less than this is finding the gate, not choosing another place. */
export const SAME_PLACE_METRES = 60;
/** A phone less sure than this of where it is should have its pin checked on the map. */
export const ROUGH_METRES = 40;

export function metresBetween(a: Point, b: Point): number {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** What a point with no street name is called: the same words as the server's. */
export function pointLabel(p: Point): string {
  return `Pinned point ${p.lat.toFixed(5)}, ${p.lng.toFixed(5)}`;
}
