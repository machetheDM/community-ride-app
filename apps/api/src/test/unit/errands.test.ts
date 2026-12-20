import { describe, expect, it } from "@jest/globals";
import {
  ERRAND_DEFAULTS,
  ESTIMATE_NOTICE,
  depositCents,
  depositReference,
  estimateList,
  groupByStore,
  itemKey,
  limitRefusal,
  ourErrandShareCents,
  packRefusal,
  payeeDetailsRefusal,
  payeeVisible,
  prescriptionsEnabled,
  settingsFrom,
  shopperFeeCents,
} from "@ride/db/errands";
import { encryptField } from "@ride/db/crypto";
import { errandRelation, presentErrand, type ErrandRecord } from "@/lib/errands";
import { Prisma } from "@ride/db";

/** The rules of shopper and pharmacy errands (ADR 0017, threat model ER-1 to ER-8). */

describe("the deposit, step 1", () => {
  it("is half the estimate, rounded up to the next R10", () => {
    expect(depositCents(10_000, 50)).toBe(5_000); // R100 → R50
    expect(depositCents(10_100, 50)).toBe(6_000); // R101 → R50.50 → R60
    expect(depositCents(1, 50)).toBe(1_000); // a cent still asks for R10
    expect(depositCents(0, 50)).toBe(0);
  });

  it("uses the last price recorded per store and flags an item with none", () => {
    const prices = new Map([["s1\u0000sunlight soap 750g", 2_499]]);
    const result = estimateList(
      [
        { storeId: "s1", name: "Sunlight  Soap 750g!", quantity: 2 },
        { storeId: "s2", name: "Sunlight soap 750g", quantity: 1 },
      ],
      (store, key) => prices.get(`${store}\u0000${key}`)
    );
    expect(result.goodsCents).toBe(4_998);
    expect(result.unpriced).toBe(1);
    expect(result.lines.map((l) => l.estimateCents)).toEqual([4_998, null]);
  });

  it("matches names whatever their case, spacing or punctuation", () => {
    expect(itemKey("  White BREAD, 700g ")).toBe("white bread 700g");
  });

  it("says the owner's words on the screen", () => {
    expect(ESTIMATE_NOTICE).toBe(
      "An estimate from our last records. The final amount is what the till charges; you'll see each slip."
    );
  });
});

describe("fees and limits", () => {
  it("charges the fixed part plus a part per store", () => {
    expect(shopperFeeCents(ERRAND_DEFAULTS, 3)).toBe(2_500 + 3 * 1_000);
  });

  it("takes 30% of the shopper fee, and the whole pharmacy service fee", () => {
    expect(ourErrandShareCents("SHOPPER", { shopperFeeCents: 4_500, serviceFeeCents: 0 }, 30)).toBe(1_350);
    expect(ourErrandShareCents("PHARMACY", { shopperFeeCents: 0, serviceFeeCents: 1_500 }, 30)).toBe(1_500);
  });

  it("refuses goods past the limit, and not at it", () => {
    expect(limitRefusal(60_000, ERRAND_DEFAULTS)).toBeNull();
    expect(limitRefusal(60_001, ERRAND_DEFAULTS)).toMatch(/R600.00/);
  });

  it("marks the fees as placeholders until the owner sets them", () => {
    expect(ERRAND_DEFAULTS.feesSetByOwner).toBe(false);
    const row = { shopperFeeBase: "30", shopperFeePerStore: "5", pharmacyServiceFee: "20", orderLimit: "600", depositPercent: 50 };
    expect(settingsFrom({ ...row, feesSetAt: null }).feesSetByOwner).toBe(false);
    expect(settingsFrom({ ...row, feesSetAt: new Date() }).shopperFeeBaseCents).toBe(3_000);
  });
});

describe("packing", () => {
  it("needs every line decided and a slip from every store bought from", () => {
    const items = [
      { storeId: "a", status: "FOUND" as const, pricePaid: "10" },
      { storeId: "b", status: "NOT_FOUND" as const, pricePaid: null },
    ];
    expect(packRefusal(items, [])).toMatch(/till slip/);
    expect(packRefusal(items, ["a"])).toBeNull();
    expect(packRefusal([{ storeId: "a", status: "ASKED", pricePaid: null }], ["a"])).toMatch(/every item/);
  });

  it("groups lines by store in the order the stores first appear", () => {
    expect(groupByStore([{ storeId: "b" }, { storeId: "a" }, { storeId: "b" }]).map((g) => [g.storeId, g.lines.length])).toEqual([
      ["b", 2],
      ["a", 1],
    ]);
  });
});

describe("payee accounts", () => {
  it("are checked before saving", () => {
    const good = { bank: "Test Bank", accountHolder: "Test Shopper", accountNumber: "0000123456", branchCode: "000000" };
    expect(payeeDetailsRefusal(good)).toBeNull();
    expect(payeeDetailsRefusal({ ...good, accountNumber: "12ab" })).toMatch(/6 to 13/);
  });

  it("are visible only from acceptance until the errand closes", () => {
    expect(["REQUESTED", "ACCEPTED", "DEPOSIT_CONFIRMED", "PACKED", "DELIVERED", "CANCELLED", "DECLINED"].filter((s) => payeeVisible(s as never))).toEqual([
      "ACCEPTED",
      "DEPOSIT_CONFIRMED",
      "PACKED",
    ]);
  });

  it("get a reference that names no person or item", () => {
    expect(depositReference("cm123abcdef")).toBe("KM-ABCDEF");
  });
});

describe("prescriptions", () => {
  it("are off unless the switch is exactly true", () => {
    expect(prescriptionsEnabled({})).toBe(false);
    expect(prescriptionsEnabled({ PHARMACY_PRESCRIPTIONS_ENABLED: "1" })).toBe(false);
    expect(prescriptionsEnabled({ PHARMACY_PRESCRIPTIONS_ENABLED: "true" })).toBe(true);
  });
});

describe("who sees an errand", () => {
  const viewer = (userId: string, role = "CUSTOMER") => ({ userId, role });
  const shopperErrand = { kind: "SHOPPER", customerId: "c", payeeUserId: null, status: "REQUESTED" };

  it("lets an approved shopper see an open list, and nobody else", () => {
    expect(errandRelation(viewer("c"), shopperErrand, false)).toBe("CUSTOMER");
    expect(errandRelation(viewer("s", "RIDER"), shopperErrand, true)).toBe("SHOPPER");
    expect(errandRelation(viewer("s", "RIDER"), shopperErrand, false)).toBeNull();
    expect(errandRelation(viewer("x", "RIDER"), { ...shopperErrand, payeeUserId: "s", status: "ACCEPTED" }, true)).toBeNull();
  });

  it("never shows a pharmacy order to a shopper", () => {
    expect(errandRelation(viewer("s", "RIDER"), { ...shopperErrand, kind: "PHARMACY" }, true)).toBeNull();
  });

  function record(status: string, kind = "SHOPPER"): ErrandRecord {
    const d = (v: string) => new Prisma.Decimal(v);
    return {
      id: "cmerrand000001",
      kind,
      status,
      customerId: "c",
      payeeUserId: "s",
      complexId: null,
      pickupStoreId: "a",
      deliveryAddress: "1 Test Street",
      deliveryLat: 0,
      deliveryLng: 0,
      addressNote: null,
      requestEnc: kind === "PHARMACY" ? encryptField("Test syrup") : null,
      needsPrescription: false,
      scriptKey: null,
      scriptCheckedAt: null,
      storeCount: 1,
      goodsEstimate: d("100"),
      depositDue: d("50"),
      shopperFee: d("35"),
      serviceFee: d("0"),
      deliveryFee: d("20"),
      orderLimit: d("600"),
      depositPercent: 50,
      acceptedAt: null,
      depositConfirmedAt: null,
      packedAt: null,
      deliveredAt: null,
      balanceConfirmedAt: null,
      cancelledAt: null,
      declineReason: null,
      createdAt: new Date(0),
      customer: { name: "Test Customer" },
      payee: {
        name: "Test Shopper",
        payeeAccount: {
          detailsEnc: encryptField(JSON.stringify({ bank: "Test Bank", accountHolder: "Test Shopper", accountNumber: "0000123456", branchCode: "000000" })),
        },
      },
      items: [],
      slips: [],
      order: null,
    } as unknown as ErrandRecord;
  }

  it("shows the payee's account to the customer while open, never to the shopper (ER-1)", () => {
    const names = new Map<string, string>();
    expect((presentErrand(record("ACCEPTED"), "CUSTOMER", names) as { payee: unknown }).payee).toMatchObject({ accountNumber: "0000123456" });
    expect((presentErrand(record("DELIVERED"), "CUSTOMER", names) as { payee: unknown }).payee).toBeNull();
    expect(JSON.stringify(presentErrand(record("ACCEPTED"), "SHOPPER", names))).not.toContain("0000123456");
  });

  it("does not give a shopper the customer's address", () => {
    expect(JSON.stringify(presentErrand(record("ACCEPTED"), "SHOPPER", new Map()))).not.toContain("Test Street");
  });

  it("reads a pharmacy order's text to its customer", () => {
    expect((presentErrand(record("REQUESTED", "PHARMACY"), "CUSTOMER", new Map()) as { request: string }).request).toBe("Test syrup");
  });
});
