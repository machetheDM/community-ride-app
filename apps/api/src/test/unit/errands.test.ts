import { describe, expect, it } from "@jest/globals";
import {
  ERRAND_DEFAULTS,
  ESTIMATE_NOTICE,
  depositCents,
  depositReference,
  estimateList,
  groupByStore,
  itemKey,
  knownCustomerRefusal,
  isErrandCloseReason,
  limitRefusal,
  listDepositCents,
  ourErrandShareCents,
  packRefusal,
  payeeDetailsRefusal,
  payeeVisible,
  prescriptionsEnabled,
  settingsFrom,
  shopperFeeCents,
  customerWaits,
  pharmacyTasks,
  type PharmacyDeskFacts,
} from "@ride/db/errands";
import { alertsFor, type ErrandEvent } from "@ride/db/errand-alerts";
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

  it("is null, never R0, while any line has no price", () => {
    expect(listDepositCents([{ estimateCents: null }], 50)).toBeNull();
    expect(listDepositCents([{ estimateCents: 9_000 }, { estimateCents: null }], 50)).toBeNull();
    expect(listDepositCents([{ estimateCents: 0 }], 50)).toBeNull();
    expect(listDepositCents([], 50)).toBeNull();
    expect(listDepositCents([{ estimateCents: 6_000 }, { estimateCents: 4_500 }], 50)).toBe(6_000);
  });

  it("treats a record of R0 as no price", () => {
    expect(estimateList([{ storeId: "s", name: "Test", quantity: 1 }], () => 0)).toMatchObject({ unpriced: 1, goodsCents: 0 });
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
  it("charges R10 for one or two stores, and one step of 40% more (R14) from three", () => {
    expect([1, 2, 3, 4, 5].map((n) => shopperFeeCents(ERRAND_DEFAULTS, n))).toEqual([1_000, 1_000, 1_400, 1_400, 1_400]);
  });

  it("takes 30% of the shopping fee and of the R10 pharmacy service fee (R4.20, R3)", () => {
    expect(ourErrandShareCents("SHOPPER", { shopperFeeCents: 1_400, serviceFeeCents: 0 }, 30)).toBe(420);
    expect(ourErrandShareCents("PHARMACY", { shopperFeeCents: 0, serviceFeeCents: ERRAND_DEFAULTS.pharmacyServiceFeeCents }, 30)).toBe(300);
  });

  it("keeps Errand Agent lists for customers with enough completed rides or deliveries, a setting (question 22)", () => {
    expect(knownCustomerRefusal(0)).toMatch(/finished a ride or delivery/);
    expect(knownCustomerRefusal(1)).toBeNull();
    expect(knownCustomerRefusal(2, 3)).toMatch(/finished 3 rides or deliveries/);
    expect(knownCustomerRefusal(0, 0)).toBeNull();
  });

  it("refuses goods past the limit, and not at it", () => {
    expect(limitRefusal(60_000, ERRAND_DEFAULTS)).toBeNull();
    expect(limitRefusal(60_001, ERRAND_DEFAULTS)).toMatch(/R600.00/);
  });

  it("reads the settings row, and marks fees not set by the owner", () => {
    expect(ERRAND_DEFAULTS.feesSetByOwner).toBe(true);
    const row = { shopperFeeBase: "12", shopperFeeBigListStores: 4, shopperFeeBigListPercent: 50, pharmacyServiceFee: "20", orderLimit: "600", depositPercent: 50, minCompletedJobs: 2 };
    expect(settingsFrom({ ...row, feesSetAt: null }).feesSetByOwner).toBe(false);
    const read = settingsFrom({ ...row, feesSetAt: new Date() });
    expect([shopperFeeCents(read, 3), shopperFeeCents(read, 4)]).toEqual([1_200, 1_800]);
    expect(read.minCompletedJobs).toBe(2);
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

  it("are visible from when there is a deposit to pay until the rest is recorded as paid", () => {
    const all = ["REQUESTED", "ACCEPTED", "DEPOSIT_CONFIRMED", "PACKED", "DELIVERED", "CANCELLED", "DECLINED"] as const;
    const seen = (facts: { depositSet: boolean; balancePaid: boolean }) => all.filter((status) => payeeVisible({ status, ...facts }));
    // Not before there is a deposit to pay, and not once the rest is recorded as paid.
    expect(seen({ depositSet: false, balancePaid: false })).toEqual([]);
    expect(seen({ depositSet: true, balancePaid: true })).toEqual([]);
    expect(seen({ depositSet: true, balancePaid: false })).toEqual([
      "ACCEPTED",
      "DEPOSIT_CONFIRMED",
      "PACKED",
      "DELIVERED",
    ]);
  });

  it("get a reference that names no person or item", () => {
    expect(depositReference("cm123abcdef")).toBe("KM-ABCDEF");
  });
});

describe("closing a stuck errand", () => {
  it("takes a reason from the list only", () => {
    expect(isErrandCloseReason("NO_REPLY")).toBe(true);
    expect(["", "no reply", "toString", null].some(isErrandCloseReason)).toBe(false);
  });
});

describe("alerts", () => {
  const facts = { shopperFee: "10.00", deliveryFee: "18.00", storeName: "Test Spaza", depositReturnDue: true } as const;
  const EVENTS: ErrandEvent[] = ["SENT", "TAKEN", "PRICED", "OVER_LIMIT", "APPROVED", "DECLINED", "CALL_REQUIRED", "REPLY", "DEPOSIT_CONFIRMED", "QUESTION", "ANSWER", "PACKED", "DELIVERED", "DELIVERY_FAILED", "CANCELLED", "CLOSED"];

  it.each(EVENTS)("say something short on %s, and nothing about health, money paid or an account", (event) => {
    for (const kind of ["SHOPPER", "PHARMACY"] as const) {
      const alerts = alertsFor(event, { ...facts, kind, depositSet: event !== "TAKEN" });
      expect(alerts.length).toBeGreaterThan(0);
      for (const a of alerts) {
        expect(`${a.title} ${a.body}`).not.toMatch(/pharm|medic|script|prescri|refunded|account number|bank/i);
        expect(a.title.length).toBeLessThanOrEqual(40);
        if (kind === "PHARMACY") expect(`${a.title} ${a.body}`).not.toContain(facts.storeName);
      }
    }
  });

  it("asks for the deposit only once there is one", () => {
    const taken = (depositSet: boolean) => alertsFor("TAKEN", { ...facts, kind: "SHOPPER", depositSet })[0].title;
    expect(taken(true)).toMatch(/Pay the deposit/);
    expect(taken(false)).not.toMatch(/Pay/);
  });
});

describe("prescriptions", () => {
  it("are on unless the switch is exactly false (the owner's decision)", () => {
    expect(prescriptionsEnabled({})).toBe(true);
    expect(prescriptionsEnabled({ PHARMACY_PRESCRIPTIONS_ENABLED: "0" })).toBe(true);
    expect(prescriptionsEnabled({ PHARMACY_PRESCRIPTIONS_ENABLED: "false" })).toBe(false);
  });
});

describe("who sees an errand", () => {
  const viewer = (userId: string, role = "CUSTOMER") => ({ userId, role });
  const shopperErrand = { kind: "SHOPPER", customerId: "c", payeeUserId: null, status: "REQUESTED" };

  it("lets an approved shopper see an open list, and nobody else", () => {
    expect(errandRelation(viewer("c"), shopperErrand, false)).toBe("CUSTOMER");
    expect(errandRelation(viewer("s", "ERRAND_AGENT"), shopperErrand, true)).toBe("SHOPPER");
    expect(errandRelation(viewer("s", "ERRAND_AGENT"), shopperErrand, false)).toBeNull();
    expect(errandRelation(viewer("x", "ERRAND_AGENT"), { ...shopperErrand, payeeUserId: "s", status: "ACCEPTED" }, true)).toBeNull();
  });

  it("never shows a pharmacy order to a shopper", () => {
    expect(errandRelation(viewer("s", "ERRAND_AGENT"), { ...shopperErrand, kind: "PHARMACY" }, true)).toBeNull();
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
    expect((presentErrand(record("DELIVERED"), "CUSTOMER", names) as { payee: unknown }).payee).not.toBeNull();
    const paid = { ...record("DELIVERED"), balanceConfirmedAt: new Date(0) } as ErrandRecord;
    expect((presentErrand(paid, "CUSTOMER", names) as { payee: unknown }).payee).toBeNull();
    expect(JSON.stringify(presentErrand(record("ACCEPTED"), "SHOPPER", names))).not.toContain("0000123456");
  });

  it("does not give a shopper the customer's address", () => {
    expect(JSON.stringify(presentErrand(record("ACCEPTED"), "SHOPPER", new Map()))).not.toContain("Test Street");
  });

  it("reads a pharmacy order's text to its customer", () => {
    expect((presentErrand(record("REQUESTED", "PHARMACY"), "CUSTOMER", new Map()) as { request: string }).request).toBe("Test syrup");
  });
});

describe("what the pharmacist does next", () => {
  const facts = (over: Partial<PharmacyDeskFacts>): PharmacyDeskFacts => ({
    status: "REQUESTED", needsPrescription: false, scriptSent: false, scriptChecked: false, callWaiting: false, balanceConfirmed: false, lastAuthor: null, ...over,
  });

  it.each([
    ["a new order", {}, ["PRICE"]],
    ["an unanswered question, before anything else", { lastAuthor: "CUSTOMER" }, ["REPLY", "PRICE"]],
    ["a question already answered", { lastAuthor: "PHARMACY" }, ["PRICE"]],
    ["a script not sent yet: the customer's move", { needsPrescription: true }, []],
    ["a script to check, before the price", { needsPrescription: true, scriptSent: true }, ["CHECK_SCRIPT"]],
    ["a checked script", { needsPrescription: true, scriptSent: true, scriptChecked: true }, ["PRICE"]],
    ["a call they asked for, before the price", { callWaiting: true }, ["CALL"]],
    ["a priced order", { status: "ACCEPTED" }, ["FIND_DEPOSIT"]],
    ["a paid deposit", { status: "DEPOSIT_CONFIRMED" }, ["SEAL"]],
    ["a question while the rider is on the way", { status: "PACKED", lastAuthor: "CUSTOMER" }, ["REPLY", "FIND_REST"]],
    ["a delivered order not paid in full", { status: "DELIVERED", lastAuthor: "CUSTOMER" }, ["FIND_REST"]],
    ["a finished order", { status: "DELIVERED", balanceConfirmed: true }, []],
    ["a question left before a block: no reply can be sent, the order goes on", { lastAuthor: "CUSTOMER", contactClosed: true }, ["PRICE"]],
    ["a declined order with a question left", { status: "DECLINED", lastAuthor: "CUSTOMER" }, []],
  ] as [string, Partial<PharmacyDeskFacts>, string[]][])("%s", (_name, over, tasks) => {
    expect(pharmacyTasks(facts(over))).toEqual(tasks);
  });

  it("does not count money to look for as a customer waiting", () => {
    expect(customerWaits(pharmacyTasks(facts({ status: "ACCEPTED" })))).toBe(false);
    expect(customerWaits(pharmacyTasks(facts({ status: "PACKED", lastAuthor: "CUSTOMER" })))).toBe(true);
  });
});
