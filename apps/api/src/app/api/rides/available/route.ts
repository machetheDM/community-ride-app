import { NextRequest } from "next/server";
import { blockedWith } from "@ride/db/blocks";
import { sameWorld } from "@ride/db/review";
import { prisma } from "@/lib/prisma";
import { assertRole, auditRefusals, requireViewer } from "@/lib/actor";
import { ok } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import { AuthorizationError } from "@/lib/errors";
import { noteOnline } from "@/lib/online";
import { workRefusal } from "@/lib/policy";
import { availableRideSelect, presentAvailableRide } from "@/lib/views";
import { amountDue, loadPricingPolicy } from "@/lib/fare";

/**
 * Rides waiting for a driver, for a driver who may take one.
 *
 * Used to answer any signed-in user, customers included, with every waiting
 * customer's name, phone number and both addresses (threat model RD-7). Now only
 * an approved, online driver with an approved vehicle sees the list, and what
 * they see is the area, the distances, the fare and the vehicle type. The
 * customer's name, phone and exact pickup arrive in the ride once they accept.
 */
export const GET = withErrorHandler(async (req: NextRequest) => {
  const viewer = await requireViewer(req);

  return auditRefusals(
    viewer,
    { action: "ride.available.list", entityType: "Driver", entityId: viewer.driverId ?? null },
    async () => {
      assertRole(viewer, "DRIVER");
      const driver = viewer.driverId
        ? await prisma.driver.findUnique({
            where: { id: viewer.driverId },
            select: {
              isApproved: true,
              isOnline: true,
              currentLat: true,
              currentLng: true,
              vehicle: { select: { isApproved: true } },
            },
          })
        : null;
      if (!driver) throw new AuthorizationError("Not a registered driver");
      const refusal = workRefusal(driver);
      if (refusal) throw new AuthorizationError(refusal);
      await noteOnline(viewer);

      const rides = await prisma.ride.findMany({
        where: {
          status: "REQUESTED",
          driverId: null,
          customerId: { notIn: [viewer.userId, ...(await blockedWith(prisma, viewer.userId))] },
          // A reviewer never sees a real customer's ride, nor a driver a reviewer's (RV-3).
          customer: sameWorld(viewer.review),
        },
        select: availableRideSelect,
        orderBy: { createdAt: "asc" },
        take: 30,
      });

      const position = { lat: driver.currentLat, lng: driver.currentLng };
      // For a ride for two or more, what the group discount would make it, so the
      // driver decides on accepting with the amount in front of them (R1).
      const policy = rides.some((r) => r.passengers > 1) ? await loadPricingPolicy() : null;
      return ok(
        rides.map((ride) => ({
          ...presentAvailableRide(ride, position),
          groupDiscount:
            policy && ride.passengers > 1
              ? {
                  percent: policy.groupDiscountPercent,
                  payable: amountDue(Number(ride.fareEstimate), policy.groupDiscountPercent, 0).payable,
                }
              : null,
        }))
      );
    }
  );
});
