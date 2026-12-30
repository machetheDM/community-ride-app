import { NextRequest } from "next/server";
import { requireActiveUser } from "@/lib/auth";
import { parseBody, fareQuoteSchema } from "@/lib/validate";
import { ok } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import { getMapsConfig, maps, withMaps } from "@/lib/maps";
import { chargeMaps } from "@/lib/shared-limit";
import { requireService } from "@/lib/services";
import {
  amountDue,
  calculateFare,
  fareForPassengers,
  loadPricingPolicy,
  maxPassengers,
  VEHICLE_RATES,
} from "@/lib/fare";

/**
 * Fare and ETA preview for the booking screen.
 *
 * The customer app used to compute this itself from a hardcoded 5 km, so the
 * quoted price bore no relation to the trip. Now one routed distance is priced
 * across every vehicle type in a single upstream call, so switching between Sedan
 * and Minivan on the booking screen costs nothing extra — the ETA is the same road,
 * only the rate card differs.
 *
 * This is a preview, not a commitment: `POST /api/rides` re-derives the fare
 * server-side when the ride is actually created.
 *
 * With `passengers` (R1), each quote is the fare for all of them, says the most
 * people that vehicle type carries and whether this many fit, and the answer
 * carries what the group discount would make it, so the booking screen can explain
 * the price without doing sums of its own.
 */
export const POST = withErrorHandler(async (req: NextRequest) => {
  // An active account, not just a signature: every quote is a billable Routes
  // call, and a suspended account's 30-day token must not keep spending them.
  const { userId } = await requireActiveUser(req);
  await requireService("RIDES");
  await chargeMaps(userId);

  const { origin, destination, passengers } = await parseBody(req, fareQuoteSchema);

  const [eta, policy] = await Promise.all([
    withMaps(() => maps().getETA(getMapsConfig(), origin, destination)),
    loadPricingPolicy(),
  ]);

  const quotes = Object.keys(VEHICLE_RATES).map((vehicleType) => {
    const fare = fareForPassengers(
      calculateFare(vehicleType, eta.distanceKm, eta.durationMinutes, policy),
      passengers,
      policy
    );
    const seats = maxPassengers(vehicleType);
    const one = calculateFare(vehicleType, eta.distanceKm, eta.durationMinutes, policy);
    return {
      // Every count this type can carry, priced here, so the booking screen's people
      // counter changes the price without another billed Routes call (RD-13).
      byPassengers: Array.from({ length: seats }, (_, i) => {
        const total = fareForPassengers(one, i + 1, policy).total;
        return {
          passengers: i + 1,
          total,
          withGroupDiscount: i >= 1 ? amountDue(total, policy.groupDiscountPercent, policy.platformFeePercent).payable : null,
        };
      }),
      ...fare,
      maxPassengers: seats,
      fits: passengers <= seats,
      // Only a ride for two or more can have the discount, and only if the driver gives it.
      withGroupDiscount:
        passengers >= 2 ? amountDue(fare.total, policy.groupDiscountPercent, policy.platformFeePercent).payable : null,
    };
  });

  return ok({
    distanceKm: eta.distanceKm,
    durationMinutes: eta.durationMinutes,
    passengers,
    groupDiscountPercent: policy.groupDiscountPercent,
    quotes,
  });
});
