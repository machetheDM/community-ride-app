import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireViewer } from "@/lib/actor";
import { ok } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import { NotFoundError } from "@/lib/errors";
import { earningsSince, earningsSummary, type EarnedJob } from "@/lib/earnings";

/**
 * What the signed-in driver or rider took, by South African day (28 December 2026, the driver
 * app's new look). The app worked this out itself from its last 100 rides, by the phone's clock,
 * and a rider could see only a count of deliveries.
 *
 * - A driver: the fare each completed ride was closed at, after any group discount, and the
 *   seats that boarded on each completed event trip. Both were paid to the driver directly.
 * - A rider: the delivery fee of each delivery handed over, an errand's included.
 *
 * Amounts, dates and counts only: no ride, person or address. What is owed to us is not taken
 * off here; the statement beside it says that (GET /api/operators/me/statement).
 */
export const GET = withErrorHandler(async (req: NextRequest) => {
  const viewer = await requireViewer(req, "DRIVER", "RIDER");
  const now = new Date();
  const since = earningsSince(now);

  if (viewer.role === "RIDER") {
    if (!viewer.riderId) throw new NotFoundError("Rider profile");
    const rows = await prisma.delivery.findMany({
      where: { riderId: viewer.riderId, status: "DELIVERED", deliveredAt: { gte: since } },
      select: { deliveredAt: true, order: { select: { deliveryFee: true } } },
    });
    return ok(earningsSummary(rows.map((d) => ({ at: d.deliveredAt!, amount: Number(d.order.deliveryFee) })), now));
  }

  if (!viewer.driverId) throw new NotFoundError("Driver profile");
  const [rides, trips] = await Promise.all([
    prisma.ride.findMany({
      where: { driverId: viewer.driverId, status: "COMPLETED", completedAt: { gte: since } },
      select: { completedAt: true, fareActual: true, fareEstimate: true },
    }),
    prisma.groupTrip.findMany({
      where: { driverId: viewer.driverId, status: "COMPLETED", completedAt: { gte: since } },
      select: { completedAt: true, requests: { where: { status: "COMPLETED" }, select: { seats: true, pricePerSeat: true } } },
    }),
  ]);
  const jobs: EarnedJob[] = [
    ...rides.map((r) => ({ at: r.completedAt!, amount: Number(r.fareActual ?? r.fareEstimate) })),
    ...trips.map((t) => ({ at: t.completedAt!, amount: t.requests.reduce((sum, r) => sum + r.seats * Number(r.pricePerSeat), 0) })),
  ];
  return ok(earningsSummary(jobs, now));
});
