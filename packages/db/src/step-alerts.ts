/**
 * What a phone says when the next step of a ride, an order or an event trip starts. The owner
 * asked for an alert at every step; these are its words, in one place, for the API and the
 * portal. Errands have their own (`errand-alerts.ts`).
 *
 * A push is read on a lock screen by whoever is near the phone, and passes through Expo or
 * Google: no text here names a customer, an address, a phone number or what was ordered.
 * Sentence case and no emoji, as on the screens (AGENTS.md, "The look"). Imports nothing, so
 * anything may use it.
 */
export interface Alert {
  title: string;
  body: string;
}

const seatCount = (n: number) => `${n} ${n === 1 ? "seat" : "seats"}`;

// ─── Rides ────────────────────────────────────────────────────

export type RideStep = "ACCEPTED" | "DRIVER_ARRIVED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";

/** What the customer hears. `by` is who made the move; a customer is not told of their own. */
export function rideAlert(step: RideStep, by: "DRIVER" | "ADMIN"): Alert {
  switch (step) {
    case "ACCEPTED":
      return { title: "Driver found", body: "A driver accepted your ride and is on the way." };
    case "DRIVER_ARRIVED":
      return { title: "Your driver has arrived", body: "Your driver is waiting at the pickup point." };
    case "IN_PROGRESS":
      return { title: "Trip started", body: "Enjoy your ride." };
    case "COMPLETED":
      return { title: "Trip completed", body: "Thank you for riding with Kasi Move." };
    case "CANCELLED":
      return {
        title: "Ride cancelled",
        body: by === "DRIVER" ? "Your driver had to cancel. Open the app to request another." : "Our team cancelled your ride. Open the app to read more.",
      };
  }
}

export function driverNearAlert(minutes: number): Alert {
  return {
    title: "Your driver is almost there",
    body: `About ${minutes} minute${minutes === 1 ? "" : "s"} away. Please go to the pickup point.`,
  };
}

/** The driver whose accepted ride was cancelled by someone else. */
export const RIDE_LOST: Alert = { title: "Ride cancelled", body: "The ride you accepted was cancelled. You are free for another." };

// ─── Store orders ─────────────────────────────────────────────

export type OrderStep = "CONFIRMED" | "PREPARING" | "READY_FOR_PICKUP" | "CANCELLED";

export function orderAlert(step: OrderStep, facts: { riderAssigned: boolean; by: "MERCHANT" | "ADMIN" }): Alert {
  switch (step) {
    case "CONFIRMED":
      return { title: "Order accepted", body: "The store has accepted your order." };
    case "PREPARING":
      return { title: "Being prepared", body: "The store is preparing your order." };
    case "READY_FOR_PICKUP":
      return { title: "Your order is ready", body: facts.riderAssigned ? "Your rider can collect it now." : "It is waiting for a rider." };
    case "CANCELLED":
      return {
        title: "Order cancelled",
        body: facts.by === "MERCHANT" ? "Sorry, the store could not complete your order." : "Our team cancelled your order. Open the app to read more.",
      };
  }
}

/** The rider who has taken the job: it can be collected. */
export function readyForRiderAlert(storeName: string): Alert {
  return { title: "Ready to collect", body: `${storeName} has the order ready.` };
}

/** The rider whose job was cancelled under them, before or after they collected it. */
export function deliveryLostAlert(collected: boolean): Alert {
  return {
    title: "Delivery cancelled",
    body: collected ? "The order was cancelled. Speak to our team about the goods before you go on." : "The order was cancelled. You are free for another job.",
  };
}

// ─── Deliveries ───────────────────────────────────────────────

export type DeliveryStep = "ASSIGNED" | "AT_PICKUP" | "PICKED_UP" | "EN_ROUTE" | "NEAR_DOOR" | "DELIVERED" | "FAILED";

/**
 * What the customer hears as the rider goes. One wording for a store's order and an errand's,
 * so nothing gives away that an order came from a pharmacy (ER-14).
 */
export function deliveryAlert(step: DeliveryStep): Alert {
  switch (step) {
    case "ASSIGNED":
      return { title: "A rider has your delivery", body: "They are on the way to collect it." };
    case "AT_PICKUP":
      return { title: "Your rider is there to collect", body: "We will tell you when your order is on the way." };
    case "PICKED_UP":
      return { title: "Your order is collected", body: "Your rider has it." };
    case "EN_ROUTE":
      return { title: "Your order is on the way", body: "Keep your handover code ready. It is in the app." };
    case "NEAR_DOOR":
      return { title: "Your rider is almost there", body: "Give them your handover code at the door." };
    case "DELIVERED":
      return { title: "Delivered", body: "Your order has been delivered. Enjoy." };
    case "FAILED":
      return { title: "Delivery problem", body: "We could not complete your delivery. Our team will be in touch." };
  }
}

// ─── Event trips ──────────────────────────────────────────────

export const tripAlert = {
  /** To each passenger. */
  booked: (event: string): Alert => ({
    title: "Your event trip is booked",
    body: `An operator has taken your trip to ${event}. Open My trips for the vehicle and your boarding code.`,
  }),
  countered: (event: string, pricePerSeat: number): Alert => ({
    title: "An operator made a counter-offer",
    body: `R${pricePerSeat} a seat to ${event}. Answer within 30 minutes in My trips.`,
  }),
  completed: (event: string): Alert => ({ title: "Trip completed", body: `Thank you for travelling to ${event} with Kasi Move.` }),
  /** To passengers and operators alike. */
  eventCancelled: (event: string): Alert => ({ title: "Event cancelled", body: `${event} is cancelled, and so is your trip to it.` }),
  /** To the operator, who until now had to keep looking. */
  counterTaken: (event: string, seats: number): Alert => ({
    title: "Your offer was accepted",
    body: `${seatCount(seats)} to ${event}. The trip is yours.`,
  }),
  counterRefused: (event: string): Alert => ({
    title: "Your offer was not taken",
    body: `Nobody took your price for the trip to ${event}. You can make another offer on a different trip.`,
  }),
  seatsChanged: (event: string, seats: number): Alert => ({
    title: "A passenger cancelled",
    body: seats > 0 ? `Your trip to ${event} now has ${seatCount(seats)} booked.` : `Your trip to ${event} has no passengers left.`,
  }),
};
