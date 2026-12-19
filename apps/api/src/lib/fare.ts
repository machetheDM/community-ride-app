import { DEFAULT_SEATS, type VehicleTypeName } from "@ride/db/trips";
import { prisma } from "@/lib/prisma";

/**
 * Server-side fare calculation.
 *
 * Previously the customer app computed the fare itself and posted it as
 * `fareEstimate`, which the API stored verbatim. Two problems with that: the
 * estimate assumed a flat 5 km for every trip regardless of the actual route, and
 * a client-supplied price is a client-controlled price — nothing stopped a crafted
 * request booking a R0 ride.
 *
 * Fare is now derived here from the real routed distance and duration, priced
 * against the `PricingConfig` table (which was already seeded but read by nothing).
 */

/**
 * Per-vehicle rate card.
 *
 * These are the exact figures the customer app was already using, moved server-side
 * unchanged so this refactor does not quietly reprice anyone's ride. The app now
 * displays what the server calculates rather than calculating its own.
 */
export const VEHICLE_RATES: Record<string, { base: number; perKm: number }> = {
  SEDAN: { base: 15, perKm: 7 },
  MINIVAN: { base: 20, perKm: 10 },
  BAKKIE: { base: 25, perKm: 12 },
  SCOOTER: { base: 10, perKm: 5 },
  BICYCLE: { base: 8, perKm: 3 },
};

/** Policy that applies across every vehicle type. Falls back to the seeded values. */
export interface PricingPolicy {
  perMinuteRate: number;
  minimumFare: number;
  platformFeePercent: number;
  /** The discount a driver may give a ride for two or more people (R1). */
  groupDiscountPercent: number;
}

const FALLBACK_POLICY: PricingPolicy = {
  perMinuteRate: 1.5,
  minimumFare: 25,
  // The owner's decision (15 December 2026): 30% of every ride, event trip and delivery fee.
  platformFeePercent: 30,
  // The owner's request (17 December 2026, R1): 30% off a ride for two or more, if the driver agrees.
  groupDiscountPercent: 30,
};

/** Prisma returns Decimal columns as Decimal instances, not numbers. */
function toNumber(value: unknown, fallback: number): number {
  if (value === null || value === undefined) return fallback;
  const n = Number(String(value));
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Loads pricing policy from the database.
 *
 * A missing row or an unreachable database falls back to the seeded defaults rather
 * than failing the booking — a ride that cannot be priced is a ride that cannot be
 * taken, and the fallback matches what is in the seed anyway.
 */
export async function loadPricingPolicy(configName = "Standard Ride"): Promise<PricingPolicy> {
  try {
    const config = await prisma.pricingConfig.findFirst({
      where: { name: configName, isActive: true },
    });
    if (!config) return FALLBACK_POLICY;

    return {
      perMinuteRate: toNumber(config.perMinuteRate, FALLBACK_POLICY.perMinuteRate),
      minimumFare: toNumber(config.minimumFare, FALLBACK_POLICY.minimumFare),
      platformFeePercent: toNumber(
        config.platformFeePercent,
        FALLBACK_POLICY.platformFeePercent
      ),
      groupDiscountPercent: clampPercent(
        toNumber(config.groupDiscountPercent, FALLBACK_POLICY.groupDiscountPercent)
      ),
    };
  } catch {
    return FALLBACK_POLICY;
  }
}

export interface FareBreakdown {
  vehicleType: string;
  distanceKm: number;
  durationMinutes: number;
  baseFare: number;
  distanceFare: number;
  timeFare: number;
  /** What the customer pays, after the minimum-fare floor. */
  total: number;
  /** Platform's cut of the total. */
  platformFee: number;
  /** What the driver nets. */
  driverEarnings: number;
  minimumApplied: boolean;
  currency: "ZAR";
}

/**
 * Pure fare calculation — no database, no network, unit-testable.
 *
 * Rounds to 2 decimals at the end only. Rounding each component first drifts by a
 * few cents on longer trips.
 */
export function calculateFare(
  vehicleType: string,
  distanceKm: number,
  durationMinutes: number,
  policy: PricingPolicy
): FareBreakdown {
  const rates = VEHICLE_RATES[vehicleType] ?? VEHICLE_RATES.SEDAN;

  const safeDistance = Number.isFinite(distanceKm) && distanceKm > 0 ? distanceKm : 0;
  const safeDuration = Number.isFinite(durationMinutes) && durationMinutes > 0 ? durationMinutes : 0;

  const baseFare = rates.base;
  const distanceFare = rates.perKm * safeDistance;
  const timeFare = policy.perMinuteRate * safeDuration;

  const subtotal = baseFare + distanceFare + timeFare;
  const minimumApplied = subtotal < policy.minimumFare;
  const total = round2(minimumApplied ? policy.minimumFare : subtotal);

  const platformFee = round2((total * policy.platformFeePercent) / 100);

  return {
    vehicleType: VEHICLE_RATES[vehicleType] ? vehicleType : "SEDAN",
    distanceKm: safeDistance,
    durationMinutes: safeDuration,
    baseFare,
    distanceFare: round2(distanceFare),
    timeFare: round2(timeFare),
    total,
    platformFee,
    driverEarnings: round2(total - platformFee),
    minimumApplied,
    currency: "ZAR",
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** A percentage from configuration, kept inside [0, 99] so a typo cannot make a ride free. */
function clampPercent(n: number): number {
  return Math.min(99, Math.max(0, n));
}

// ─── Travelling with others (R1) ──────────────────────────────

/**
 * Most people one ride may carry in a vehicle of this type: its usual passenger
 * seats (`@ride/db/trips`), and at least one, because a scooter or bicycle ride
 * still carries the person who booked it.
 */
export function maxPassengers(vehicleType: string): number {
  return Math.max(1, DEFAULT_SEATS[vehicleType as VehicleTypeName] ?? 1);
}

/** Why `passengers` cannot ride in this vehicle, or null when they can. */
export function passengersRefusal(passengers: number, seats: number): string | null {
  if (!Number.isInteger(passengers) || passengers < 1) return "Say how many people are travelling";
  if (passengers > Math.max(1, seats)) {
    return seats <= 1
      ? "This ride carries one person"
      : `This vehicle carries up to ${seats} people`;
  }
  return null;
}

/**
 * The fare for everyone on the ride: each person pays the one-person fare (after
 * its minimum), as the owner asked, "unlike in Uber, we charge the amount twice".
 * Rounded once, at the end.
 */
export function fareForPassengers(fare: FareBreakdown, passengers: number, policy: PricingPolicy): FareBreakdown & {
  passengers: number;
  perPerson: number;
} {
  const count = Math.max(1, Math.floor(passengers));
  const total = round2(fare.total * count);
  const platformFee = round2((total * policy.platformFeePercent) / 100);
  return {
    ...fare,
    passengers: count,
    perPerson: fare.total,
    total,
    platformFee,
    driverEarnings: round2(total - platformFee),
  };
}

export interface AmountDue {
  /** The fare for everyone, before any discount. */
  fare: number;
  /** 0 when there is none. */
  discountPercent: number;
  discount: number;
  /** What the customer pays the driver. */
  payable: number;
  /** Our share of what is paid, after the discount. */
  platformFee: number;
  driverEarnings: number;
}

/**
 * What a ride costs once the driver has chosen whether to give the group
 * discount: R100 for two at 30% off is R70, and our 30% fee is R21 (the owner's
 * answer to the backlog's question 2: the fee is on what is paid).
 */
export function amountDue(fare: number, discountPercent: number, platformFeePercent: number): AmountDue {
  const percent = clampPercent(Number.isFinite(discountPercent) ? discountPercent : 0);
  const safeFare = Number.isFinite(fare) && fare > 0 ? fare : 0;
  const discount = round2((safeFare * percent) / 100);
  const payable = round2(safeFare - discount);
  const platformFee = round2((payable * platformFeePercent) / 100);
  return {
    fare: round2(safeFare),
    discountPercent: percent,
    discount,
    payable,
    platformFee,
    driverEarnings: round2(payable - platformFee),
  };
}
