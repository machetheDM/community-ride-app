import { describe, expect, it } from "@jest/globals";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { deliveryJobPush } from "@ride/db/dispatch";
import {
  RIDE_LOST,
  deliveryAlert,
  deliveryLostAlert,
  driverNearAlert,
  orderAlert,
  readyForRiderAlert,
  rideAlert,
  tripAlert,
  type Alert,
  type DeliveryStep,
  type OrderStep,
  type RideStep,
} from "@ride/db/step-alerts";

const RIDE: RideStep[] = ["ACCEPTED", "DRIVER_ARRIVED", "IN_PROGRESS", "COMPLETED", "CANCELLED"];
const ORDER: OrderStep[] = ["CONFIRMED", "PREPARING", "READY_FOR_PICKUP", "CANCELLED"];
const DELIVERY: DeliveryStep[] = ["ASSIGNED", "AT_PICKUP", "PICKED_UP", "EN_ROUTE", "NEAR_DOOR", "DELIVERED", "FAILED"];

const all: Alert[] = [
  ...RIDE.flatMap((s) => [rideAlert(s, "DRIVER"), rideAlert(s, "ADMIN")]),
  ...ORDER.flatMap((s) => [
    orderAlert(s, { riderAssigned: true, by: "MERCHANT" }),
    orderAlert(s, { riderAssigned: false, by: "ADMIN" }),
  ]),
  ...DELIVERY.map(deliveryAlert),
  RIDE_LOST,
  driverNearAlert(1),
  driverNearAlert(3),
  readyForRiderAlert("Test Store"),
  deliveryLostAlert(true),
  deliveryLostAlert(false),
  deliveryJobPush({ storeName: "Test Store", deliveryFee: 15 }),
  tripAlert.booked("Test Event"),
  tripAlert.countered("Test Event", 50),
  tripAlert.completed("Test Event"),
  tripAlert.counterTaken("Test Event", 1),
  tripAlert.counterRefused("Test Event"),
  tripAlert.eventCancelled("Test Event"),
  tripAlert.seatsChanged("Test Event", 0),
  tripAlert.seatsChanged("Test Event", 3),
];

const EMOJI = /\p{Extended_Pictographic}/u;

describe("the words of an alert", () => {
  it("are plain: no emoji, sentence case, and short enough for a lock screen", () => {
    for (const { title, body } of all) {
      expect(title + body).not.toMatch(EMOJI);
      expect(title).toMatch(/^[A-Z]/);
      // Sentence case: after the first word, only a name may start with a capital.
      const capitals = title.split(" ").slice(1).filter((w) => /^[A-Z]/.test(w));
      expect(capitals).toEqual([]);
      expect(title.length).toBeLessThanOrEqual(40);
      expect(body.length).toBeLessThanOrEqual(120);
    }
  });

  it("say the same for a store's order and an errand's, so nothing names a pharmacy or a store", () => {
    for (const step of DELIVERY) {
      const said = deliveryAlert(step);
      expect(`${said.title} ${said.body}`).not.toMatch(/pharmac|medicine|store|shop/i);
    }
  });

  it("say whether a ready order has a rider", () => {
    expect(orderAlert("READY_FOR_PICKUP", { riderAssigned: true, by: "MERCHANT" }).body).toContain("rider can collect");
    expect(orderAlert("READY_FOR_PICKUP", { riderAssigned: false, by: "MERCHANT" }).body).toContain("waiting for a rider");
  });

  it("count seats and minutes properly", () => {
    expect(tripAlert.counterTaken("Test Event", 1).body).toContain("1 seat to");
    expect(tripAlert.seatsChanged("Test Event", 3).body).toContain("3 seats booked");
    expect(tripAlert.seatsChanged("Test Event", 0).body).toContain("no passengers left");
    expect(driverNearAlert(1).body).toContain("1 minute away");
  });
});

/** The next alert must not bring the emoji back: no server source file may hold one. */
describe("server source", () => {
  const ROOT = join(__dirname, "../../../../..");
  const sources = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      if (["generated", "node_modules", "test"].includes(e.name)) return [];
      const path = join(dir, e.name);
      return e.isDirectory() ? sources(path) : /\.tsx?$/.test(e.name) ? [path] : [];
    });

  it("has no emoji", () => {
    const files = ["apps/api/src", "apps/merchant-portal/src", "packages/db/src", "packages/push-service/src"].flatMap((d) => sources(join(ROOT, d)));
    expect(files.length).toBeGreaterThan(100);
    // © ® ™ count as pictographs in Unicode and are ordinary text here.
    const found = files.filter((f) => EMOJI.test(readFileSync(f, "utf8").replace(/[©®™]/g, "")));
    expect(found.map((f) => relative(ROOT, f))).toEqual([]);
  });
});
