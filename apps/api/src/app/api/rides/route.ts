import { NextRequest } from "next/server";
import { ACTIVE_RIDE_STATUSES } from "@ride/db/lifecycle";
import { blockedWith } from "@ride/db/blocks";
import { sameWorld } from "@ride/db/review";
import { prisma } from "@/lib/prisma";
import { requireMayStart } from "@/lib/start-job";
import { requireService } from "@/lib/services";
import { requireViewer } from "@/lib/actor";
import { parseBody, rideCreateSchema } from "@/lib/validate";
import { ok, created } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import { getPagination, paginatedResponse } from "@/lib/pagination";
import { geocodeCached, getMapsConfig, maps, withMaps } from "@/lib/maps";
import { chargeMaps } from "@/lib/shared-limit";
import { calculateFare, fareForPassengers, loadPricingPolicy, maxPassengers, passengersRefusal } from "@/lib/fare";
import { ValidationError } from "@/lib/errors";
import { sendPushToMany } from "@/lib/notifications";
import { logger } from "@/lib/logger";
import { coarseArea } from "@/lib/geo";
import { rideListScope, rideRelation } from "@/lib/policy";
import { presentRide, rideSelect } from "@/lib/views";

/**
 * The caller's rides: a customer's own bookings, a driver's assigned trips, or
 * every ride for an admin.
 *
 * This used to filter by customer only when a token was present, so a request
 * without one returned every customer's rides, each carrying the driver's full
 * record (PLAN.md section 2, hole 1; threat model RD-1). No token is now a 401,
 * and the scope comes from `policy.ts`, never from the query string.
 */
export const GET = withErrorHandler(async (req: NextRequest) => {
  const viewer = await requireViewer(req);
  const { page, pageSize, skip } = getPagination(req);
  const { searchParams } = new URL(req.url);
  const active = searchParams.get("active") === "true";

  const scope = rideListScope(viewer);
  if (!scope) return ok(paginatedResponse({ items: [], total: 0, page, pageSize }));

  const where = {
    ...scope,
    ...(active ? { status: { in: [...ACTIVE_RIDE_STATUSES] } } : {}),
  };

  const [rides, total] = await Promise.all([
    prisma.ride.findMany({
      where,
      select: rideSelect,
      orderBy: { createdAt: "desc" },
      skip,
      take: pageSize,
    }),
    prisma.ride.count({ where }),
  ]);

  // The scope already limits the list; asking the same policy per row means a
  // mistake in one of the two cannot widen the response on its own.
  const items = rides.flatMap((ride) => {
    const relation = rideRelation(viewer, ride);
    return relation ? [presentRide(ride, relation)] : [];
  });
  return ok(paginatedResponse({ items, total, page, pageSize }));
});

/**
 * Resolves one endpoint of a trip to coordinates.
 *
 * Prefers what the app supplied — those came from an autocomplete selection and are
 * exact — and geocodes the typed address only when they are missing. That keeps a
 * ride bookable from an older app build while avoiding a billable geocode on the
 * common path.
 */
async function resolveEndpoint(
  address: string,
  lat: number | undefined,
  lng: number | undefined
): Promise<{ lat: number; lng: number; address: string }> {
  if (typeof lat === "number" && typeof lng === "number") {
    return { lat, lng, address };
  }
  const geocoded = await withMaps(() => geocodeCached(address));
  return { lat: geocoded.lat, lng: geocoded.lng, address: geocoded.formatted || address };
}

export const POST = withErrorHandler(async (req: NextRequest) => {
  const viewer = await requireViewer(req);
  const body = await parseBody(req, rideCreateSchema);
  await requireService("RIDES");
  // Before any billed call: accepted terms, and no hold by our team (ADR 0021).
  await requireMayStart(viewer.userId);

  // How many people (R1), checked against the seats of the vehicle type asked
  // for, before any billed call. The driver's own vehicle is checked again when
  // they accept.
  const tooMany = passengersRefusal(body.passengers, maxPassengers(body.vehicleType));
  if (tooMany) throw new ValidationError(tooMany, { passengers: [tooMany] });

  // Every booking routes the trip, and geocodes each end the app sent no point
  // for. Those are billed Maps calls like the ones behind /api/maps/*, and used
  // to have no limit at all (threat model RD-13): counted against the account
  // before any is made, so a refused booking spends nothing.
  const missingPoints = [
    [body.pickupLat, body.pickupLng],
    [body.dropoffLat, body.dropoffLng],
  ].filter(([lat, lng]) => typeof lat !== "number" || typeof lng !== "number").length;
  await chargeMaps(viewer.userId, 1 + missingPoints);

  // Both endpoints resolved before pricing — every ride now carries real
  // coordinates instead of the 0,0 default that used to land every trip in the
  // Gulf of Guinea.
  const [pickup, dropoff] = await Promise.all([
    resolveEndpoint(body.pickupAddress, body.pickupLat, body.pickupLng),
    resolveEndpoint(body.dropoffAddress, body.dropoffLat, body.dropoffLng),
  ]);

  const [eta, policy] = await Promise.all([
    withMaps(() =>
      maps().getETA(
        getMapsConfig(),
        { lat: pickup.lat, lng: pickup.lng },
        { lat: dropoff.lat, lng: dropoff.lng }
      )
    ),
    loadPricingPolicy(),
  ]);

  // Priced here, not by the caller. The client no longer has a say. Each person
  // pays the one-person fare (R1); the client sent a count, never an amount.
  const fare = fareForPassengers(
    calculateFare(body.vehicleType, eta.distanceKm, eta.durationMinutes, policy),
    body.passengers,
    policy
  );

  const ride = await prisma.ride.create({
    data: {
      customerId: viewer.userId,
      pickupLat: pickup.lat,
      pickupLng: pickup.lng,
      pickupAddress: pickup.address,
      dropoffLat: dropoff.lat,
      dropoffLng: dropoff.lng,
      dropoffAddress: dropoff.address,
      fareEstimate: fare.total,
      distanceKm: eta.distanceKm,
      durationMinutes: eta.durationMinutes,
      vehicleType: fare.vehicleType,
      paymentMethod: body.paymentMethod,
      passengers: fare.passengers,
      ...(body.pickupNote ? { pickupNote: body.pickupNote } : {}),
      ...(body.scheduledAt ? { scheduledAt: new Date(body.scheduledAt) } : {}),
    },
    select: rideSelect,
  });

  // Alert available drivers. Nothing did this before — the driver app polled
  // /api/rides/available and a request sat unseen until someone happened to
  // refresh, which on a thin township driver pool is the difference between a
  // ride being taken and being abandoned.
  //
  // Deliberately not awaited into the response path: a slow or failing push must
  // not delay or fail a ride that is already created.
  notifyAvailableDrivers(ride.id, viewer, pickup.address, fare.total, eta.distanceKm, fare.passengers).catch(() => {
    /* notifyAvailableDrivers already logs; a failed alert never fails a booking */
  });

  return created({ ...presentRide(ride, "CUSTOMER"), fareBreakdown: fare });
});

/**
 * Fans a new-ride alert out to online, approved drivers.
 *
 * Bounded with `take` because this is a broadcast: an unbounded fan-out would grow
 * with the driver roster and turn one booking into an arbitrarily large push batch.
 * Ordering by most recently updated favours drivers whose location is freshest, so
 * the cap tends to select the ones actually driving.
 *
 * The push says roughly where, never the pickup address. It goes to up to 50
 * operators' lock screens, through Expo's servers outside South Africa, before
 * any of them has accepted, and the address is often the customer's home (threat
 * model RD-9). The address is in the ride once a driver accepts it.
 */
async function notifyAvailableDrivers(
  rideId: string,
  customer: { userId: string; review?: boolean },
  pickupAddress: string,
  fare: number,
  distanceKm: number,
  passengers: number
): Promise<void> {
  try {
    const drivers = await prisma.driver.findMany({
      where: {
        isOnline: true,
        isApproved: true,
        vehicle: { isApproved: true },
        // Not a driver who booked it themselves, nor one with a block between them and the customer.
        userId: { notIn: [customer.userId, ...(await blockedWith(prisma, customer.userId))] },
        user: { pushToken: { not: null }, isActive: true, ...sameWorld(customer.review) },
      },
      select: { user: { select: { pushToken: true } } },
      orderBy: { updatedAt: "desc" },
      take: 50,
    });

    if (!drivers.length) return;

    const area = coarseArea(pickupAddress);
    await sendPushToMany(
      drivers.map((d) => d.user.pushToken),
      "New ride request",
      `${area ? `Pickup in ${area}` : "Pickup nearby"} · ${distanceKm.toFixed(1)} km trip · ${
        passengers > 1 ? `${passengers} people · ` : ""
      }R${fare.toFixed(2)}`,
      { rideId, screen: "available" }
    );
  } catch (error) {
    logger.warn("[rides] failed to notify available drivers", {
      rideId,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}
