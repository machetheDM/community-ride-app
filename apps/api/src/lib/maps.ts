import type { MapsConfig, Address, LatLng } from "@ride/maps-service";
import {
  geocodeAddress,
  getETA,
  getPlaceCoordinates,
  getRoute,
  MapsError,
  NoResultError,
  placesAutocomplete,
  QuotaError,
  reverseGeocode,
} from "@ride/maps-service";
import { AppError, NotFoundError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { standinMaps } from "@/lib/maps-standin";

/**
 * The single place that knows where the Maps key comes from.
 *
 * `GOOGLE_MAPS_SERVER_KEY` is a *different* key from the one in the mobile apps:
 *   - App key   → Maps SDK render only, restricted by bundle ID / package name.
 *                 Its SKU is free at unlimited volume, so an extracted copy costs
 *                 nothing.
 *   - Server key → Geocoding, Routes and Places. Restricted by API, not
 *                 by IP: Cloud Run has no fixed egress address. These SKUs bill per request, so this key must never
 *                 reach a client bundle. It is read here, server-side only, and is
 *                 deliberately not prefixed NEXT_PUBLIC_.
 */

export class MapsNotConfiguredError extends MapsError {
  constructor() {
    super("Maps is not configured on this server", 503);
    this.name = "MapsNotConfiguredError";
  }
}

/**
 * Resolved per call rather than at module load.
 *
 * Reading it at import would make the whole API fail to boot when the key is
 * absent — which is wrong, because rides, orders and auth all work fine without
 * Maps. Only the `/api/maps/*` routes should degrade.
 */
export function getMapsConfig(): MapsConfig {
  const apiKey = process.env.GOOGLE_MAPS_SERVER_KEY;

  if (!apiKey) {
    // The stand-in ignores the config; it only must not throw (lib/maps-standin.ts).
    if (mapsStandinActive()) return { apiKey: "development-stand-in" };
    throw new MapsNotConfiguredError();
  }

  return {
    apiKey,
    regionCode: process.env.GOOGLE_MAPS_REGION ?? "ZA",
    languageCode: "en",
    timeoutMs: 5000,
  };
}

/** True when the server can serve Maps requests at all. */
export function isMapsConfigured(): boolean {
  return Boolean(process.env.GOOGLE_MAPS_SERVER_KEY) || mapsStandinActive();
}

/**
 * True when the development stand-in answers Maps calls (lib/maps-standin.ts):
 * only on a developer's machine (NODE_ENV=development, which `next dev` sets and
 * the Docker image never does), only when asked for (MAPS_DEV_STANDIN=true), and
 * never when a real key is present, which always wins.
 */
export function mapsStandinActive(env: Record<string, string | undefined> = process.env): boolean {
  return env.NODE_ENV === "development" && env.MAPS_DEV_STANDIN === "true" && !env.GOOGLE_MAPS_SERVER_KEY;
}

const realMaps = { getETA, getRoute, placesAutocomplete, getPlaceCoordinates, geocodeAddress, reverseGeocode };

/**
 * The Maps functions every route calls: Google's, or in development the stand-in.
 * Resolved per call, like the config, so a key set while running takes over.
 */
export function maps(): typeof realMaps {
  if (!mapsStandinActive()) return realMaps;
  if (!standinWarned) {
    standinWarned = true;
    logger.warn("Maps answered by the development stand-in: TEST places and straight-line estimates, not Google (MAPS_DEV_STANDIN)");
  }
  return standinMaps as unknown as typeof realMaps;
}
let standinWarned = false;

// ─── Geocode cache ────────────────────────────────────────────

interface CacheEntry {
  value: Address;
  expiresAt: number;
}

/**
 * TTL cache over geocoding results.
 *
 * This is a cost control, not a latency optimisation. Geocoding is 10,000 free
 * calls a month and $5 per 1,000 after that, and a hyperlocal service geocodes the
 * same handful of township pickup points over and over — the same taxi rank, the
 * same shopping complex entrance. Caching those collapses a large share of billable
 * calls into one.
 *
 * Process-local and therefore per-instance, exactly like the rate limiter in
 * `rate-limit.ts`. Behind multiple Cloud Run instances each keeps its own copy, so
 * the hit rate drops but correctness does not change. A shared cache (Memorystore)
 * would be the next step if instance count ever grows.
 */
const geocodeCache = new Map<string, CacheEntry>();

const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // Addresses do not move.
const MAX_CACHE_ENTRIES = 5_000;

function cacheKey(address: string): string {
  return address.trim().toLowerCase().replace(/\s+/g, " ");
}

function sweep(now: number): void {
  for (const [key, entry] of geocodeCache) {
    if (entry.expiresAt <= now) geocodeCache.delete(key);
  }
}

/**
 * Geocodes an address, serving repeats from cache.
 *
 * `geocoder` is injectable so the cache can be tested without reaching Google —
 * the same seam `@ride/maps-service` provides through `MapsConfig.fetchImpl`.
 * Callers in production always use the default.
 */
export async function geocodeCached(
  address: string,
  geocoder: (config: MapsConfig, address: string) => Promise<Address> = (config, address) => maps().geocodeAddress(config, address)
): Promise<Address> {
  const key = cacheKey(address);
  const now = Date.now();

  const hit = geocodeCache.get(key);
  if (hit && hit.expiresAt > now) return hit.value;

  // Config resolved before the call so a missing key fails fast, without a
  // cache write and without an outbound request.
  const config = getMapsConfig();
  const result = await geocoder(config, address);

  if (geocodeCache.size >= MAX_CACHE_ENTRIES) {
    sweep(now);
    // Still full after sweeping: drop the oldest insertion. Map preserves order.
    if (geocodeCache.size >= MAX_CACHE_ENTRIES) {
      const oldest = geocodeCache.keys().next();
      if (!oldest.done) geocodeCache.delete(oldest.value);
    }
  }

  geocodeCache.set(key, { value: result, expiresAt: now + CACHE_TTL_MS });
  return result;
}

/** Test-only hook, mirroring `__resetRateLimitStore`. */
export function __resetGeocodeCache(): void {
  geocodeCache.clear();
}

// ─── Naming a point (R2) ──────────────────────────────────────

export interface NamedPoint {
  lat: number;
  lng: number;
  /** The nearest place's name, or the point written out when there is none. */
  formatted: string;
  /** False when no place was found: the customer should add a note for the driver. */
  named: boolean;
}

/** "Pinned point -26.26500, 27.85900": what an unnamed pickup is called. */
export function pinnedPointLabel(point: LatLng): string {
  return `Pinned point ${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}`;
}

/**
 * Names the point after the nearest place, or keeps the point itself. Never a
 * refusal for want of a name: some streets have none, and that is the reason
 * the owner asked for this (R2). Outside South Africa nothing is looked up, so
 * a phone on the wrong side of the world costs nothing.
 *
 * Repeats within about 11 metres are served from the geocode cache.
 */
export async function namePoint(point: LatLng): Promise<NamedPoint> {
  const unnamed = { lat: point.lat, lng: point.lng, formatted: pinnedPointLabel(point), named: false };
  if (!isPlausibleZaCoordinate(point)) return unnamed;

  const key = `@${point.lat.toFixed(4)},${point.lng.toFixed(4)}`;
  try {
    const address = await geocodeCached(key, (config) => maps().reverseGeocode(config, point));
    return { lat: point.lat, lng: point.lng, formatted: address.formatted, named: true };
  } catch (error) {
    if (error instanceof NoResultError) return unnamed;
    throw toAppError(error);
  }
}

/** Rough sanity bounds for South Africa, used to reject nonsense coordinates. */
export function isPlausibleZaCoordinate(point: LatLng): boolean {
  return (
    point.lat >= -35.5 && point.lat <= -21.5 && point.lng >= 15.5 && point.lng <= 33.5
  );
}

// ─── Error bridging ───────────────────────────────────────────

/**
 * Translates a `MapsError` into the API's `AppError` hierarchy.
 *
 * `withErrorHandler` only recognises `AppError`, so without this every upstream
 * Google failure — including an ordinary "no such address" — would surface as an
 * opaque 500. `@ride/maps-service` deliberately does not import the API's error
 * classes (it has no business depending on the app that consumes it), so the
 * translation happens here instead.
 *
 * Quota exhaustion is logged at error level: it is the one failure mode that costs
 * money and needs a human, rather than a bad address the customer can just retype.
 */
export function toAppError(error: unknown): unknown {
  if (error instanceof MapsNotConfiguredError) {
    logger.error("Maps request attempted but GOOGLE_MAPS_SERVER_KEY is not set");
    return new AppError("Maps is unavailable on this server", 503, "MAPS_NOT_CONFIGURED");
  }
  if (error instanceof QuotaError) {
    logger.error("Google Maps quota exceeded or key rejected", {
      upstreamStatus: error.upstreamStatus,
    });
    return new AppError("Maps is temporarily unavailable", 503, "MAPS_QUOTA");
  }
  if (error instanceof NoResultError) {
    return new NotFoundError("Address");
  }
  if (error instanceof MapsError) {
    logger.warn("Google Maps request failed", {
      message: error.message,
      upstreamStatus: error.upstreamStatus,
    });
    return new AppError("Could not reach the maps service", 502, "MAPS_UPSTREAM");
  }
  return error;
}

/** Runs a maps call, rethrowing failures in the API's error vocabulary. */
export async function withMaps<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    throw toAppError(error);
  }
}
