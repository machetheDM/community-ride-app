import { describe, it, expect } from "@jest/globals";
import { encryptField } from "@ride/db/crypto";
import { Prisma } from "@ride/db";
import {
  checkHandoverCode,
  countItems,
  DEFAULT_ITEM_DISCOUNT,
  deliveryFeeFor,
  itemDeliveryFee,
  itemDiscountFrom,
  itemDiscountPercent,
  HANDOVER_MAX_ATTEMPTS,
  newHandoverCode,
  outsideZoneRefusal,
  revealHandoverCode,
  type StoreForPricing,
} from "@/lib/delivery";
import { riderAcceptRefusal, riderWorkRefusal, type Viewer } from "@/lib/policy";
import { deliveryStatusSchema } from "@/lib/validate";

describe("handover codes", () => {
  it("are four digits, from the full range, and stored encrypted", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const { code, stored } = newHandoverCode();
      expect(code).toMatch(/^\d{4}$/);
      expect(stored).toMatch(/^v1\./);
      expect(stored).not.toContain(code);
      expect(revealHandoverCode(stored)).toBe(code);
      seen.add(code);
    }
    // Two hundred draws from ten thousand codes repeat rarely; a constant or a
    // tiny range would collapse this set.
    expect(seen.size).toBeGreaterThan(180);
  });

  it("accept the right code and refuse a wrong one", () => {
    const stored = encryptField("2468");
    expect(checkHandoverCode(stored, 0, "2468")).toBe("OK");
    expect(checkHandoverCode(stored, 0, "2469")).toBe("WRONG");
    expect(checkHandoverCode(stored, 0, "246")).toBe("WRONG");
  });

  it("lock at the limit, even against the right code", () => {
    const stored = encryptField("2468");
    expect(checkHandoverCode(stored, HANDOVER_MAX_ATTEMPTS - 1, "2468")).toBe("OK");
    expect(checkHandoverCode(stored, HANDOVER_MAX_ATTEMPTS, "2468")).toBe("LOCKED");
  });

  it("cannot be completed by code when none was stored, or the stored one is unreadable", () => {
    expect(checkHandoverCode(null, 0, "2468")).toBe("MISSING");
    expect(checkHandoverCode("v1.not.a.real-ciphertext", 0, "2468")).toBe("MISSING");
    expect(revealHandoverCode("garbage")).toBeNull();
  });

  it("must be sent with delivered, and only with a rider's own moves", () => {
    expect(deliveryStatusSchema.safeParse({ status: "DELIVERED" }).success).toBe(false);
    expect(deliveryStatusSchema.safeParse({ status: "DELIVERED", handoverCode: "12345" }).success).toBe(false);
    expect(deliveryStatusSchema.safeParse({ status: "DELIVERED", handoverCode: "1234" }).success).toBe(true);
    expect(deliveryStatusSchema.safeParse({ status: "PICKED_UP" }).success).toBe(true);
    expect(deliveryStatusSchema.safeParse({ status: "ASSIGNED" }).success).toBe(false);
    expect(deliveryStatusSchema.safeParse({ status: "PENDING" }).success).toBe(false);
  });
});

describe("a store's delivery fee and zone", () => {
  const complex = { deliveryFee: "18.00", deliveryRadiusKm: 5, lat: -26.2, lng: 28.04, isActive: true };
  const inComplex: StoreForPricing = { deliveryFee: "25.00", lat: -26.2, lng: 28.04, complex };
  const standAlone: StoreForPricing = { deliveryFee: "25.00", lat: -26.2, lng: 28.04, complex: null };

  it("is the complex's fee for a store in an active complex, the store's own otherwise", () => {
    expect(String(deliveryFeeFor(inComplex))).toBe("18.00");
    expect(String(deliveryFeeFor(standAlone))).toBe("25.00");
    expect(String(deliveryFeeFor({ ...inComplex, complex: { ...complex, isActive: false } }))).toBe("25.00");
  });

  it("refuses an address beyond the complex's radius and accepts one inside it", () => {
    expect(outsideZoneRefusal(inComplex, { lat: -26.21, lng: 28.05 })).toBeNull();
    expect(outsideZoneRefusal(inComplex, { lat: -26.0, lng: 28.04 })).toMatch(/22\.\d km from the complex; deliveries go up to 5 km/);
  });

  it("puts no radius on a stand-alone store or an inactive complex", () => {
    expect(outsideZoneRefusal(standAlone, { lat: -25.0, lng: 28.0 })).toBeNull();
    expect(outsideZoneRefusal({ ...inComplex, complex: { ...complex, isActive: false } }, { lat: -25.0, lng: 28.0 })).toBeNull();
  });
});

describe("who may take a delivery", () => {
  const working = { isApproved: true, isOnline: true, vehicle: { isApproved: true } };
  const rider: Viewer = { userId: "u-rider", role: "RIDER", riderId: "r-1" };

  it("is an approved, online rider with an approved vehicle", () => {
    expect(riderWorkRefusal(working)).toBeNull();
    expect(riderWorkRefusal({ ...working, isApproved: false })).toMatch(/not been approved/);
    expect(riderWorkRefusal({ ...working, isOnline: false })).toMatch(/Go online to see and accept deliveries/);
    expect(riderWorkRefusal({ ...working, vehicle: null })).toMatch(/Register a vehicle/);
    expect(riderWorkRefusal({ ...working, vehicle: { isApproved: false } })).toMatch(/vehicle has not been approved/);
  });

  it("holding no other delivery, and not delivering their own order", () => {
    expect(riderAcceptRefusal(working, 0, rider, { customerId: "u-cust" })).toBeNull();
    expect(riderAcceptRefusal(working, 1, rider, { customerId: "u-cust" })).toMatch(/Finish your current delivery/);
    expect(riderAcceptRefusal(working, 0, rider, { customerId: "u-rider" })).toMatch(/your own order/);
  });
});

describe("the delivery fee by number of items (backlog R4)", () => {
  const steps = DEFAULT_ITEM_DISCOUNT;

  it("matches the owner's table at a R18 base", () => {
    const table: Array<[number, number, string]> = [
      [1, 0, "18.00"],
      [2, 40, "21.60"],
      [3, 45, "29.70"],
      [4, 50, "36.00"],
      [5, 55, "40.50"],
      [6, 60, "43.20"],
    ];
    for (const [items, discount, fee] of table) {
      expect(itemDeliveryFee(18, items, steps)).toEqual({ baseFee: "18.00", items, discountPercent: discount, fee });
    }
  });

  it("stops the discount at 60% but never caps the fee", () => {
    expect(itemDiscountPercent(7, steps)).toBe(60);
    expect(itemDiscountPercent(40, steps)).toBe(60);
    // R7.20 an item from the sixth on: the fee keeps rising with every item.
    expect(itemDeliveryFee(18, 7, steps).fee).toBe("50.40");
    expect(itemDeliveryFee(18, 100, steps).fee).toBe("720.00");
    let last = 0;
    for (let n = 1; n <= 30; n++) {
      const fee = Number(itemDeliveryFee(18, n, steps).fee);
      expect(fee).toBeGreaterThan(last);
      last = fee;
    }
  });

  it("rounds once, half up, to the cent", () => {
    // 17.99 × 3 × 0.55 = 29.6835
    expect(itemDeliveryFee("17.99", 3, steps).fee).toBe("29.68");
    // 0.10 × 3 × 0.55 = 0.165, exactly half a cent: up, not to even and not down by float error.
    expect(itemDeliveryFee("0.10", 3, steps).fee).toBe("0.17");
    // 0.15 × 2 × 0.6 = 0.18; floats give 0.18 as 0.17999999999999997 if multiplied naively.
    expect(itemDeliveryFee("0.15", 2, steps).fee).toBe("0.18");
    // A fractional step still rounds to a basis point first.
    expect(itemDeliveryFee(20, 3, { twoPercent: 33.333, stepPercent: 0, maxPercent: 60 })).toMatchObject({
      discountPercent: 33.33,
      fee: "40.00",
    });
  });

  it("reads a Decimal base as a stored column comes back", () => {
    expect(itemDeliveryFee(new Prisma.Decimal("18.00"), 3, steps).fee).toBe("29.70");
  });

  it("follows the settings, held between 0% and 100%", () => {
    expect(itemDeliveryFee(18, 2, { twoPercent: 0, stepPercent: 0, maxPercent: 0 }).fee).toBe("36.00");
    expect(itemDiscountPercent(3, { twoPercent: 150, stepPercent: 5, maxPercent: 200 })).toBe(100);
    expect(itemDiscountPercent(3, { twoPercent: -20, stepPercent: 5, maxPercent: 60 })).toBe(0);
    expect(itemDiscountPercent(4, { twoPercent: 30, stepPercent: 10, maxPercent: 45 })).toBe(45);
  });

  it("refuses a base that is not money", () => {
    expect(() => itemDeliveryFee("abc", 2, steps)).toThrow();
    expect(() => itemDeliveryFee(-1, 2, steps)).toThrow();
  });

  it("counts each unit as an item", () => {
    expect(countItems([{ quantity: 3 }])).toBe(3);
    expect(countItems([{ quantity: 2 }, { quantity: 1 }])).toBe(3);
  });

  it("uses the defaults when there is no active Delivery row", () => {
    expect(itemDiscountFrom(null)).toEqual({ twoPercent: 40, stepPercent: 5, maxPercent: 60 });
    expect(
      itemDiscountFrom({ itemDiscountTwoPercent: 30, itemDiscountStepPercent: 10, itemDiscountMaxPercent: 50 })
    ).toEqual({ twoPercent: 30, stepPercent: 10, maxPercent: 50 });
  });
});
