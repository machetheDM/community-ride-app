
import { color } from "@/constants/theme";/** Group trips to events as the customer app sees them (docs/PLAN.md Phase 3). */

/** One of my seat requests (GET /api/trip-requests). */
export interface MyTrip {
  id: string;
  status: string;
  direction: "TO_EVENT" | "FROM_EVENT";
  seats: number;
  pricePerSeat: number;
  total: number;
  event: { title: string; slug: string; startsAt: string; venue: string };
  pickupPoint: { name: string; address: string; lat: number; lng: number };
  departAt: string | null;
  tripStatus: string | null;
  counter: { pricePerSeat: number; expiresAt: string } | null;
  operator: {
    firstName: string;
    /** The plate is null until `plateShownFrom`, two hours before departure (threat model PL-4). */
    vehicle: { make: string; model: string; color: string; licensePlate: string | null } | null;
    plateShownFrom: string;
  } | null;
  checkInCode: string | null;
  sharePath: string | null;
}

/** A request in these states was on a booked trip, so its operator can be reported. */
export const REPORTABLE_TRIP_STATUSES = ["BOOKED", "BOARDED", "COMPLETED", "NO_SHOW"];

export const TRIP_STATUS: Record<string, { label: string; color: string }> = {
  WAITING: { label: "Waiting for an operator", color: color.warn },
  CONFIRMING: { label: "Counter-offer: answer it", color: color.info },
  BOOKED: { label: "Booked", color: color.brand },
  BOARDED: { label: "On board", color: color.brand },
  COMPLETED: { label: "Done", color: color.muted },
  NO_SHOW: { label: "Missed", color: color.danger },
  DECLINED: { label: "You declined", color: color.muted },
  CANCELLED: { label: "Cancelled", color: color.muted },
};
