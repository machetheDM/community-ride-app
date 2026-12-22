import { afterAll, describe, expect, it } from "@jest/globals";
import { randomBytes } from "node:crypto";
import { Client } from "pg";
import { createPrismaClient } from "@ride/db";
import { REMIND_AUDIT_ACTION, runOrderReminders, type SendPush } from "@ride/db/remind";
import { GET as getConsent, PUT as putConsent } from "@/app/api/users/marketing-consent/route";
import { GET as getPopular } from "@/app/api/suggestions/popular/route";
import { GET as getForYou } from "@/app/api/suggestions/for-you/route";
import { auditRows, call, createProduct, createStore, createUser, data, prisma, request, type TestUser } from "./helpers";
import { throwawayDatabaseUrl } from "./guard";

/**
 * Backlog R5 against Postgres: marketing consent, the labelled suggestion
 * routes (run as ride_api, like every route here), and the reminder job run as
 * its own role, ride_remind (migration 9e_customer_intelligence, ADR 0012).
 */

const ownerUrl = throwawayDatabaseUrl();
const remindUrl = (() => {
  const u = new URL(ownerUrl);
  u.searchParams.set("options", "-c role=ride_remind");
  return u.toString();
})();
const remindPrisma = createPrismaClient({ connectionString: remindUrl });

afterAll(async () => {
  await remindPrisma.$disconnect();
  await prisma.$disconnect();
});

const tag = () => randomBytes(4).toString("hex");

async function placeOrder(customerId: string, storeId: string, productIds: string[], createdAt = new Date()) {
  return prisma.order.create({
    data: {
      customerId,
      storeId,
      status: "DELIVERED",
      subtotal: "10.00",
      deliveryFee: "15.00",
      total: "25.00",
      deliveryAddress: "12 Test Street, Testville, Fakecity",
      deliveryLat: -26.21,
      deliveryLng: 28.05,
      createdAt,
      items: { create: productIds.map((productId) => ({ productId, quantity: 1, unitPrice: "10.00", totalPrice: "10.00" })) },
    },
  });
}

async function consent(user: TestUser, on: boolean) {
  return call(putConsent, request("PUT", "/api/users/marketing-consent", { user, body: { marketingConsent: on } }));
}

describe("marketing consent", () => {
  it("is off for a new customer", async () => {
    const user = await createUser("CUSTOMER");
    const res = await call(getConsent, request("GET", "/api/users/marketing-consent", { user }));
    expect(res.status).toBe(200);
    expect(data(res)).toEqual({ marketingConsent: false, since: null });
  });

  it("is given and withdrawn by the customer, each change an audit row, a repeat none", async () => {
    const user = await createUser("CUSTOMER");
    expect(data(await consent(user, true))).toMatchObject({ marketingConsent: true, changed: true });
    expect(data(await consent(user, true))).toMatchObject({ marketingConsent: true, changed: false });
    expect(data(await consent(user, false))).toMatchObject({ marketingConsent: false, since: null, changed: true });

    const rows = await auditRows(user.userId);
    expect(rows.map((r) => r.action)).toEqual(["consent.marketing.granted", "consent.marketing.withdrawn"]);
    expect(rows[0]?.actorUserId).toBe(user.userId);
  });

  it("refuses anything but true or false", async () => {
    const user = await createUser("CUSTOMER");
    const res = await call(putConsent, request("PUT", "/api/users/marketing-consent", { user, body: { marketingConsent: "yes" } }));
    expect(res.status).toBe(400);
  });

  it("belongs to customers: a driver cannot set one", async () => {
    const driver = await createUser("DRIVER");
    expect((await consent(driver, true)).status).toBe(403);
  });

  it("needs a signed-in caller", async () => {
    expect((await call(getConsent, request("GET", "/api/users/marketing-consent"))).status).toBe(401);
  });
});

describe("for you: 'You might like' and 'Ride to work'", () => {
  it("reads nothing without consent", async () => {
    const user = await createUser("CUSTOMER");
    const { storeId } = await createStore();
    const pap = await createProduct(storeId);
    await placeOrder(user.userId, storeId, [pap.id]);

    const res = await call(getForYou, request("GET", "/api/suggestions/for-you", { user }));
    expect(res.status).toBe(200);
    expect(data(res)).toEqual({ marketingConsent: false, youMightLike: null, rideToWork: null });
  });

  it("with consent, gives the favourites and what others buy with them, labelled as a rule", async () => {
    const user = await createUser("CUSTOMER");
    const { storeId } = await createStore();
    const [pap, chakalaka, salad] = await Promise.all([createProduct(storeId), createProduct(storeId), createProduct(storeId)]);
    await placeOrder(user.userId, storeId, [pap.id]);
    await placeOrder(user.userId, storeId, [pap.id]);
    for (let i = 0; i < 2; i++) {
      const other = await createUser("CUSTOMER");
      await placeOrder(other.userId, storeId, [pap.id, chakalaka.id]);
    }
    const once = await createUser("CUSTOMER");
    await placeOrder(once.userId, storeId, [pap.id, salad.id]);

    await consent(user, true);
    const res = data(await call(getForYou, request("GET", "/api/suggestions/for-you", { user })));
    const like = res.youMightLike as {
      basis: { kind: string; label: string };
      favourites: { productId: string }[];
      alsoBought: { productId: string; together: number }[];
    };
    expect(like.basis.kind).toBe("rule");
    expect(like.basis.label).toMatch(/not a model/);
    expect(like.favourites.map((f) => f.productId)).toEqual([pap.id]);
    // Salad was bought with pap once: under the two-order floor.
    expect(like.alsoBought).toEqual([expect.objectContaining({ productId: chakalaka.id, together: 2 })]);
    expect(res.rideToWork).toMatchObject({ basis: { kind: "rule" }, habit: null });
  });

  it("finds the weekday ride the customer usually asks for", async () => {
    const user = await createUser("CUSTOMER");
    await consent(user, true);
    // Three of the last weekdays at 07:15 South African time, to one place.
    const days: Date[] = [];
    for (let back = 1; days.length < 3; back++) {
      const d = new Date(Date.now() - back * 24 * 60 * 60_000);
      const sa = new Date(d.getTime() + 2 * 60 * 60_000);
      if (sa.getUTCDay() >= 1 && sa.getUTCDay() <= 5) {
        days.push(new Date(`${sa.toISOString().slice(0, 10)}T07:15:00+02:00`));
      }
    }
    for (const createdAt of days) {
      await prisma.ride.create({
        data: {
          customerId: user.userId, status: "COMPLETED", createdAt,
          pickupAddress: "12 Test Street, Testville", pickupLat: -26.21, pickupLng: 28.05,
          dropoffAddress: "Test Works Gate, Fakecity", dropoffLat: -26.25, dropoffLng: 28.1,
          fareEstimate: "50.00", distanceKm: 5, vehicleType: "SEDAN",
        },
      });
    }
    const res = data(await call(getForYou, request("GET", "/api/suggestions/for-you", { user })));
    expect(res.rideToWork).toMatchObject({
      habit: { usualTime: "07:15", matchedDays: 3, dropoff: { address: "Test Works Gate, Fakecity" } },
    });
  });
});

describe("popular now", () => {
  it("counts orders near the customer, labelled as a count, and hides counts under three", async () => {
    const user = await createUser("CUSTOMER");
    const { storeId } = await createStore();
    const [hot, quiet] = await Promise.all([createProduct(storeId), createProduct(storeId)]);
    for (let i = 0; i < 3; i++) {
      const buyer = await createUser("CUSTOMER");
      await placeOrder(buyer.userId, storeId, i === 0 ? [hot.id, quiet.id] : [hot.id]);
    }

    const res = await call(getPopular, request("GET", "/api/suggestions/popular?lat=-26.2&lng=28.04", { user }));
    expect(res.status).toBe(200);
    const body = data(res) as {
      basis: { kind: string; label: string };
      items: { productId: string; lastHour: number | null; lastDay: number }[];
      stores: { storeId: string; lastDay: number }[];
    };
    expect(body.basis).toMatchObject({ kind: "count" });
    expect(body.basis.label).toMatch(/Not a prediction/);
    // Other files' orders share this database, so look for this store's own.
    expect(body.items.find((i) => i.productId === hot.id)).toMatchObject({ lastHour: 3, lastDay: 3 });
    expect(body.items.find((i) => i.productId === quiet.id)).toBeUndefined();
  });

  it("carries a product's first approved photo, and never one that is waiting, refused or removed (R3)", async () => {
    const user = await createUser("CUSTOMER");
    const { storeId } = await createStore();
    const [shown, waiting] = await Promise.all([createProduct(storeId), createProduct(storeId)]);
    const uploader = await createUser("MERCHANT");
    const photo = (productId: string, status: "PENDING" | "APPROVED" | "REJECTED" | "REMOVED", position: number) =>
      prisma.productPhoto.create({
        data: {
          productId, status, position, uploadedById: uploader.userId,
          storageKey: `test/${tag()}${tag()}`, contentType: "image/jpeg", byteSize: 3, sha256: "0".repeat(64),
        },
      });
    await photo(shown.id, "REMOVED", 0);
    const second = await photo(shown.id, "APPROVED", 2);
    const first = await photo(shown.id, "APPROVED", 1);
    await photo(waiting.id, "PENDING", 0);
    await photo(waiting.id, "REJECTED", 1);
    for (let i = 0; i < 3; i++) {
      const buyer = await createUser("CUSTOMER");
      await placeOrder(buyer.userId, storeId, [shown.id, waiting.id]);
    }
    // The same rule in "You might like".
    await placeOrder(user.userId, storeId, [shown.id, waiting.id]);
    await placeOrder(user.userId, storeId, [shown.id, waiting.id]);
    await consent(user, true);

    const popular = data(await call(getPopular, request("GET", "/api/suggestions/popular?lat=-26.2&lng=28.04", { user }))) as {
      items: { productId: string; photoId: string | null }[];
    };
    const forYou = data(await call(getForYou, request("GET", "/api/suggestions/for-you", { user }))) as {
      youMightLike: { favourites: { productId: string; photoId: string | null }[] };
    };
    for (const list of [popular.items, forYou.youMightLike.favourites]) {
      expect(list.find((i) => i.productId === shown.id)?.photoId).toBe(first.id);
      expect(list.find((i) => i.productId === waiting.id)?.photoId).toBeNull();
    }
    expect(second.id).not.toBe(first.id);
  });

  it("does not count a store far away", async () => {
    const user = await createUser("CUSTOMER");
    const res = await call(getPopular, request("GET", "/api/suggestions/popular?lat=-33.9&lng=18.4", { user }));
    expect(data(res)).toMatchObject({ items: [], stores: [] });
  });

  it("refuses a latitude off the map", async () => {
    const user = await createUser("CUSTOMER");
    expect((await call(getPopular, request("GET", "/api/suggestions/popular?lat=200&lng=0", { user }))).status).toBe(400);
  });
});

describe("the reminder job, as ride_remind", () => {
  // Friday 18 December 2026, 11:40 South African time; the habit is Fridays at 11:00.
  const now = new Date("2026-12-18T11:40:00+02:00");
  const pastFridays = ["2026-12-11", "2026-12-04", "2026-11-27"].map((d) => new Date(`${d}T11:00:00+02:00`));

  async function habitCustomer(options: { consent: boolean }) {
    const user = await createUser("CUSTOMER");
    const token = `ExponentPushToken[test-${tag()}]`;
    await prisma.user.update({
      where: { id: user.userId },
      data: { pushToken: token, marketingConsentAt: options.consent ? new Date("2026-11-01T00:00:00Z") : null },
    });
    const { storeId } = await createStore();
    const product = await createProduct(storeId);
    for (const at of pastFridays) await placeOrder(user.userId, storeId, [product.id], at);
    return { user, token, storeId, productId: product.id };
  }

  function recorder() {
    const sent: { token: string; title: string; body: string }[] = [];
    const send: SendPush = async (token, title, body) => {
      sent.push({ token, title, body });
      return 1;
    };
    return { sent, send };
  }

  it("reminds a consenting customer once, records it, and audits the run", async () => {
    const c = await habitCustomer({ consent: true });
    const { sent, send } = recorder();

    await runOrderReminders(remindPrisma, send, { now });
    await runOrderReminders(remindPrisma, send, { now: new Date(now.getTime() + 15 * 60_000) });

    expect(sent.filter((s) => s.token === c.token)).toEqual([
      expect.objectContaining({ title: "Did you forget to order?", body: expect.stringContaining("11:00") }),
    ]);
    const rows = await prisma.orderReminder.findMany({ where: { userId: c.user.userId } });
    expect(rows).toEqual([
      expect.objectContaining({ habitMinute: 660, matchedDays: 3, rule: "habit-rule-v1", pushed: true }),
    ]);
    const audit = await prisma.auditLog.findFirst({ where: { action: REMIND_AUDIT_ACTION }, orderBy: { createdAt: "desc" } });
    expect(audit).not.toBeNull();
  });

  it("never reminds a customer without consent", async () => {
    const c = await habitCustomer({ consent: false });
    const { sent, send } = recorder();
    await runOrderReminders(remindPrisma, send, { now });
    expect(sent.filter((s) => s.token === c.token)).toEqual([]);
    expect(await prisma.orderReminder.count({ where: { userId: c.user.userId } })).toBe(0);
  });

  it("does not remind a customer who ordered today", async () => {
    const c = await habitCustomer({ consent: true });
    await placeOrder(c.user.userId, c.storeId, [c.productId], new Date("2026-12-18T09:00:00+02:00"));
    const { sent, send } = recorder();
    await runOrderReminders(remindPrisma, send, { now });
    expect(sent.filter((s) => s.token === c.token)).toEqual([]);
  });

  it("sends once even when two runs overlap: the database refuses the second claim", async () => {
    const c = await habitCustomer({ consent: true });
    const { sent, send } = recorder();
    const other = createPrismaClient({ connectionString: remindUrl });
    try {
      await Promise.all([runOrderReminders(remindPrisma, send, { now }), runOrderReminders(other, send, { now })]);
    } finally {
      await other.$disconnect();
    }
    expect(sent.filter((s) => s.token === c.token)).toHaveLength(1);
    expect(await prisma.orderReminder.count({ where: { userId: c.user.userId } })).toBe(1);
  });

  it("marks a reminder the transport did not take as not pushed", async () => {
    const c = await habitCustomer({ consent: true });
    await runOrderReminders(remindPrisma, async () => 0, { now });
    expect(await prisma.orderReminder.findFirst({ where: { userId: c.user.userId } })).toMatchObject({ pushed: false });
  });
});

describe("what the reminder's role may not do", () => {
  async function asRemind(sql: string) {
    const db = new Client({ connectionString: ownerUrl });
    await db.connect();
    try {
      await db.query("BEGIN");
      await db.query("SET LOCAL ROLE ride_remind");
      await db.query(sql);
      return { ok: true as const };
    } catch (e) {
      return { ok: false as const, code: (e as { code?: string }).code ?? "" };
    } finally {
      await db.query("ROLLBACK").catch(() => undefined);
      await db.end();
    }
  }

  it.each([
    ["read a customer's phone number", `SELECT phone FROM ride."User" LIMIT 1`],
    ["read a customer's name", `SELECT name FROM ride."User" LIMIT 1`],
    ["read a delivery address", `SELECT "deliveryAddress" FROM ride."Order" LIMIT 1`],
    ["read what was ordered", `SELECT 1 FROM ride."OrderItem" LIMIT 1`],
    ["read an order's total", `SELECT total FROM ride."Order" LIMIT 1`],
    ["change a reminder's habit after the fact", `UPDATE ride."OrderReminder" SET "habitMinute" = 0`],
    ["delete a reminder", `DELETE FROM ride."OrderReminder"`],
    ["give itself consent", `UPDATE ride."User" SET "marketingConsentAt" = now()`],
    ["read the audit log", `SELECT 1 FROM ride."AuditLog" LIMIT 1`],
  ])("cannot %s", async (_what, sql) => {
    expect(await asRemind(sql)).toEqual({ ok: false, code: "42501" });
  });

  it("can read when a customer ordered", async () => {
    expect(await asRemind(`SELECT "customerId", "createdAt" FROM ride."Order" LIMIT 1`)).toEqual({ ok: true });
  });
});
