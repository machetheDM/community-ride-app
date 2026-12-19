import { describe, it, expect } from "@jest/globals";
import {
  amountDue,
  calculateFare,
  fareForPassengers,
  maxPassengers,
  passengersRefusal,
  VEHICLE_RATES,
  type PricingPolicy,
} from "@/lib/fare";

const policy: PricingPolicy = {
  perMinuteRate: 1.5,
  minimumFare: 25,
  platformFeePercent: 10,
  groupDiscountPercent: 30,
};

describe("calculateFare", () => {
  it("prices a sedan trip from distance and duration", () => {
    // 15 base + (7 × 10km) + (1.5 × 20min) = 15 + 70 + 30 = 115
    const fare = calculateFare("SEDAN", 10, 20, policy);
    expect(fare.baseFare).toBe(15);
    expect(fare.distanceFare).toBe(70);
    expect(fare.timeFare).toBe(30);
    expect(fare.total).toBe(115);
  });

  it("charges different vehicle types differently for the same trip", () => {
    const sedan = calculateFare("SEDAN", 10, 20, policy);
    const bakkie = calculateFare("BAKKIE", 10, 20, policy);
    const bicycle = calculateFare("BICYCLE", 10, 20, policy);

    expect(bakkie.total).toBeGreaterThan(sedan.total);
    expect(bicycle.total).toBeLessThan(sedan.total);
  });

  it("applies the minimum fare on very short trips", () => {
    // 8 base + (3 × 0.5km) + (1.5 × 2min) = 12.5, below the 25 minimum.
    const fare = calculateFare("BICYCLE", 0.5, 2, policy);
    expect(fare.total).toBe(25);
    expect(fare.minimumApplied).toBe(true);
  });

  it("does not flag the minimum when the calculated fare clears it", () => {
    const fare = calculateFare("SEDAN", 10, 20, policy);
    expect(fare.minimumApplied).toBe(false);
  });

  it("splits the total into platform fee and driver earnings", () => {
    const fare = calculateFare("SEDAN", 10, 20, policy);
    expect(fare.platformFee).toBe(11.5); // 10% of 115
    expect(fare.driverEarnings).toBe(103.5);
    expect(fare.platformFee + fare.driverEarnings).toBeCloseTo(fare.total, 2);
  });

  it("falls back to sedan rates for an unknown vehicle type", () => {
    const unknown = calculateFare("HELICOPTER", 10, 20, policy);
    const sedan = calculateFare("SEDAN", 10, 20, policy);
    expect(unknown.total).toBe(sedan.total);
    expect(unknown.vehicleType).toBe("SEDAN");
  });

  it("treats negative or non-finite inputs as zero rather than producing a credit", () => {
    for (const bad of [-5, NaN, Infinity]) {
      const fare = calculateFare("SEDAN", bad, bad, policy);
      expect(fare.distanceKm).toBe(0);
      expect(fare.durationMinutes).toBe(0);
      // Base 15 alone is under the minimum, so the floor applies.
      expect(fare.total).toBe(25);
    }
  });

  it("rounds money to two decimals", () => {
    const fare = calculateFare("SEDAN", 3.333, 7, policy);
    expect(fare.total).toBe(Math.round(fare.total * 100) / 100);
    expect(String(fare.total).split(".")[1]?.length ?? 0).toBeLessThanOrEqual(2);
  });

  it("covers every vehicle type the booking screen offers", () => {
    // Guards against the app offering a type the rate card has no entry for,
    // which would silently price it as a sedan.
    for (const type of ["SEDAN", "MINIVAN", "BAKKIE", "SCOOTER", "BICYCLE"]) {
      expect(VEHICLE_RATES[type]).toBeDefined();
    }
  });
});

// ─── R1: travelling with others ───────────────────────────────

describe("fareForPassengers", () => {
  const thirty = { ...policy, platformFeePercent: 30 };

  it("charges each person the one-person fare: R44 for one is R88 for two", () => {
    const one = calculateFare("SEDAN", 2, 10, thirty); // 15 + 14 + 15 = 44
    const two = fareForPassengers(one, 2, thirty);
    expect(two.passengers).toBe(2);
    expect(two.perPerson).toBe(44);
    expect(two.total).toBe(88);
    expect(two.platformFee).toBe(26.4);
    expect(two.driverEarnings).toBe(61.6);
  });

  it("multiplies after the minimum fare, so a short trip for three is three minimums", () => {
    const one = calculateFare("BICYCLE", 0.5, 2, thirty);
    expect(one.minimumApplied).toBe(true);
    expect(fareForPassengers(one, 3, thirty).total).toBe(75);
  });

  it("leaves a ride for one person exactly as before", () => {
    const one = calculateFare("SEDAN", 10, 20, thirty);
    const same = fareForPassengers(one, 1, thirty);
    expect(same.total).toBe(one.total);
    expect(same.platformFee).toBe(one.platformFee);
  });

  it("never prices fewer than one person", () => {
    const one = calculateFare("SEDAN", 10, 20, thirty);
    expect(fareForPassengers(one, 0, thirty).passengers).toBe(1);
    expect(fareForPassengers(one, 2.7, thirty).passengers).toBe(2);
  });
});

describe("amountDue", () => {
  it("is the owner's example: R100 for two at 30% off is R70, and our 30% fee is R21", () => {
    expect(amountDue(100, 30, 30)).toEqual({
      fare: 100,
      discountPercent: 30,
      discount: 30,
      payable: 70,
      platformFee: 21,
      driverEarnings: 49,
    });
  });

  it("charges the whole fare when the driver gives no discount", () => {
    const due = amountDue(100, 0, 30);
    expect(due.payable).toBe(100);
    expect(due.discount).toBe(0);
    expect(due.platformFee).toBe(30);
  });

  it("rounds to the cent once, so payable and discount add up to the fare", () => {
    const due = amountDue(78.02, 30, 30);
    expect(due.discount).toBe(23.41);
    expect(due.payable).toBe(54.61);
    expect(Math.round((due.payable + due.discount) * 100) / 100).toBe(78.02);
  });

  it("cannot make a ride free or negative, whatever the setting says", () => {
    expect(amountDue(100, 100, 30).payable).toBe(1);
    expect(amountDue(100, 250, 30).payable).toBe(1);
    expect(amountDue(100, -20, 30).payable).toBe(100);
    expect(amountDue(Number.NaN, 30, 30).payable).toBe(0);
  });
});

describe("passengers against seats", () => {
  it("reads each type's usual seats, and lets a scooter carry the one person who booked", () => {
    expect(maxPassengers("SEDAN")).toBe(4);
    expect(maxPassengers("MINIVAN")).toBe(7);
    expect(maxPassengers("BAKKIE")).toBe(2);
    expect(maxPassengers("SCOOTER")).toBe(1);
    expect(maxPassengers("HELICOPTER")).toBe(1);
  });

  it("refuses more people than seats, and a count that is not a whole person", () => {
    expect(passengersRefusal(4, 4)).toBeNull();
    expect(passengersRefusal(5, 4)).toBe("This vehicle carries up to 4 people");
    expect(passengersRefusal(2, 1)).toBe("This ride carries one person");
    expect(passengersRefusal(0, 4)).not.toBeNull();
    expect(passengersRefusal(1.5, 4)).not.toBeNull();
  });
});
