#!/usr/bin/env node
/**
 * Rehearses, over HTTP, what the testers will do on their phones
 * (docs/phone-testing.md): the same API calls, in the same order, as the apps.
 * Run it before a phone test so a broken server is found by a script, not by a
 * tester standing at a taxi rank.
 *
 *   node scripts/rehearse-phone-flows.mjs http://127.0.0.1:3000
 *
 * It needs the API running in development (sign-in codes come back in the reply)
 * with the Maps stand-in or a real Maps key, against a database seeded by
 * `npm run db:seed -w @ride/db`. It refuses any host that is not this machine or a
 * private network address, so it can never be pointed at a deployed API.
 *
 * Three flows, one per lane:
 *  1. Delivery: a customer orders from a store; the merchant confirms, prepares and
 *     marks it ready; the scooter rider goes online, takes it, picks it up and
 *     delivers it with the customer's handover code.
 *  2. Ride: a customer searches an address, gets a quote and books; the driver goes
 *     online, accepts, arrives, starts and completes.
 *  3. Event: a customer asks for seats on the demo event's trip; the minibus
 *     operator takes it; the operator boards the passenger with their code.
 *
 * Each run creates new orders, rides and trip requests, and boards the customer on one
 * event trip; after four runs every event trip has them, and the event lane fails until
 * ride_phone is dropped and set up again. Without DEV_RATE_LIMIT_PER_MINUTE, which
 * scripts/phone-test.ps1 sets, two runs within a minute meet the API's limit of 60
 * requests a minute per address (seen 6 December 2026).
 */

const base = (process.argv[2] ?? "http://127.0.0.1:3000").replace(/\/$/, "");
const host = new URL(base).hostname;
if (!/^(127\.|localhost$|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)) {
  console.error(`Refusing ${host}: rehearse only against an API on this machine or the local network.`);
  process.exit(2);
}

const PHONES = {
  customer: "+27830000004",
  merchant: "+27810000001",
  rider: "+27820000003",
  driver: "+27820000002",
  minibus: "+27820000005",
};

const results = [];
let failed = 0;

async function call(method, path, token, body) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, ok: res.ok && json?.success !== false, data: json?.data, error: json?.error, json };
}

async function step(name, fn) {
  try {
    const detail = await fn();
    results.push({ step: name, result: "PASS", detail: detail ?? "" });
    return true;
  } catch (error) {
    failed += 1;
    results.push({ step: name, result: "FAIL", detail: error.message });
    return false;
  }
}

function expectOk(r, what) {
  if (!r.ok) throw new Error(`${what}: HTTP ${r.status} ${r.error ?? JSON.stringify(r.json)?.slice(0, 200)}`);
  return r.data;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Sign-in calls are limited to 10 a minute per address (apps/api/src/proxy.ts), and
 * every phone on one Wi-Fi shares an address; so do five sign-ins here. On a 429
 * the script waits the minute out once, as a tester would be told to.
 */
async function callPaced(method, path, token, body) {
  const first = await call(method, path, token, body);
  if (first.status !== 429) return first;
  console.log(`  (sign-in limit reached; waiting a minute, as a tester would)`);
  await sleep(61_000);
  return call(method, path, token, body);
}

const tokens = {};

/**
 * Like the apps, a role signs in by code once and refreshes after that: each phone
 * number may only ask for a few codes an hour (packages/db/src/otp.ts). Refresh
 * tokens are kept between runs in a file only this user can read, in their home
 * folder, per API address. They are throwaway development tokens; delete the file to
 * start fresh. Only values shaped like a refresh token are read back and sent, and
 * only to the API this run was given, which the check at the top keeps local.
 */
const { homedir } = await import("node:os");
const { mkdirSync, readFileSync, writeFileSync } = await import("node:fs");
const { join } = await import("node:path");
// Not the system temp folder: on a shared machine anyone can write a file there.
const cacheDir = join(homedir(), ".community-ride");
const cacheFile = join(cacheDir, `rehearsal-${host.replace(/[^a-z0-9.]/gi, "_")}.json`);
/** The shape packages/db/src/refresh.ts issues: rt1_ and 32 bytes in base64url. */
const REFRESH_TOKEN = /^rt1_[A-Za-z0-9_-]{43}$/;
const ROLES = new Set(Object.keys(PHONES));
let refreshCache = {};
try {
  const stored = JSON.parse(readFileSync(cacheFile, "utf8"));
  for (const [role, token] of Object.entries(stored ?? {})) {
    if (ROLES.has(role) && typeof token === "string" && REFRESH_TOKEN.test(token)) refreshCache[role] = token;
  }
} catch {
  refreshCache = {};
}
function remember(role, session) {
  if (typeof session?.refreshToken === "string" && REFRESH_TOKEN.test(session.refreshToken)) {
    refreshCache[role] = session.refreshToken;
    mkdirSync(cacheDir, { recursive: true, mode: 0o700 });
    writeFileSync(cacheFile, JSON.stringify(refreshCache), { mode: 0o600 });
  }
}

async function signIn(role) {
  const phone = PHONES[role];
  if (refreshCache[role]) {
    const renewed = await call("POST", "/api/auth/refresh", null, { refreshToken: refreshCache[role] });
    if (renewed.ok && renewed.data?.token) {
      tokens[role] = renewed.data.token;
      remember(role, renewed.data);
      return `refreshed (no new code needed)`;
    }
  }
  const otp = expectOk(await callPaced("POST", "/api/auth/request-otp", null, { phone }), `request a code for ${role}`);
  if (!otp?.code) throw new Error("no code in the reply: is the API running in development?");
  const session = expectOk(await callPaced("POST", "/api/auth/verify-otp", null, { phone, code: otp.code }), `verify ${role}`);
  if (!session?.token) throw new Error("no token in data.token");
  tokens[role] = session.token;
  remember(role, session);
  return `${session.user?.name ?? role} signed in`;
}

// ── Sign everyone in ─────────────────────────────────────────────
for (const role of Object.keys(PHONES)) await step(`sign in: ${role}`, () => signIn(role));

// ── 1. Delivery ──────────────────────────────────────────────────
let order;
let store;
let delivery;
await step("customer: list stores", async () => {
  const stores = expectOk(await call("GET", "/api/stores", tokens.customer), "stores");
  store = stores.find((s) => s.id === "store-mamas-kitchen") ?? stores[0];
  if (!store) throw new Error("no stores: was the database seeded?");
  return `${stores.length} stores; using ${store.name}`;
});
await step("customer: open the store and order", async () => {
  const page = expectOk(await call("GET", `/api/stores/${store.id}`, tokens.customer), "store page");
  const products = (page.categories ?? []).flatMap((c) => c.products ?? []).concat(page.products ?? []);
  const product = products.find((p) => p.isAvailable !== false);
  if (!product) throw new Error("the store has no available product");
  const at = { lat: (store.lat ?? -26.265) + 0.004, lng: (store.lng ?? 27.859) + 0.004 };
  // Enough of it to clear the store's minimum order, as a customer would.
  const minimum = Number(page.minimumOrder ?? store.minimumOrder ?? 0);
  const quantity = Math.min(9, Math.max(1, Math.ceil((minimum + 1) / Number(product.price))));
  order = expectOk(
    await call("POST", "/api/orders", tokens.customer, {
      storeId: store.id,
      items: [{ productId: product.id, quantity }],
      deliveryAddress: "TEST Home A (rehearsal)",
      deliveryLat: at.lat,
      deliveryLng: at.lng,
      paymentMethod: "CASH",
    }),
    "place the order"
  );
  return `order ${order.id}, ${quantity} x ${product.name}`;
});
for (const status of ["CONFIRMED", "PREPARING", "READY_FOR_PICKUP"]) {
  await step(`merchant: order ${status}`, async () => {
    if (!order) throw new Error("no order");
    expectOk(await call("PATCH", `/api/orders/${order.id}/status`, tokens.merchant, { status }), status);
  });
}
await step("rider: go online near the store", async () => {
  expectOk(
    await call("PATCH", "/api/riders/me", tokens.rider, { isOnline: true, currentLat: store.lat, currentLng: store.lng }),
    "rider online"
  );
});
await step("rider: see the delivery and take it", async () => {
  const list = expectOk(await call("GET", "/api/deliveries/available", tokens.rider), "available deliveries");
  const items = Array.isArray(list) ? list : (list?.items ?? []);
  delivery = items.find((d) => d.orderId === order?.id || d.order?.id === order?.id) ?? items[0];
  if (!delivery) throw new Error("the rider sees no delivery");
  expectOk(await call("POST", `/api/deliveries/${delivery.id}/accept`, tokens.rider), "accept");
  return `delivery ${delivery.id}`;
});
await step("rider: picked up, on the way", async () => {
  expectOk(await call("PATCH", `/api/deliveries/${delivery.id}/status`, tokens.rider, { status: "PICKED_UP" }), "picked up");
  expectOk(await call("PATCH", `/api/deliveries/${delivery.id}/status`, tokens.rider, { status: "EN_ROUTE" }), "en route");
});
await step("rider: delivered with the customer's code", async () => {
  const seen = expectOk(await call("GET", `/api/orders/${order.id}`, tokens.customer), "customer's order");
  const code = seen.handoverCode ?? seen.delivery?.handoverCode;
  if (!code) throw new Error("the customer cannot see a handover code");
  expectOk(
    await call("PATCH", `/api/deliveries/${delivery.id}/status`, tokens.rider, { status: "DELIVERED", handoverCode: code }),
    "delivered"
  );
  const after = expectOk(await call("GET", `/api/orders/${order.id}`, tokens.customer), "order after");
  if (after.status !== "DELIVERED") throw new Error(`order is ${after.status}, not DELIVERED`);
  return "order DELIVERED";
});
await step("rider: go offline", async () => {
  expectOk(await call("PATCH", "/api/riders/me", tokens.rider, { isOnline: false }), "rider offline");
});

// ── 2. Ride ──────────────────────────────────────────────────────
let pickup;
let dropoff;
let ride;
await step("customer: search addresses", async () => {
  const session = "rehearsal-" + Date.now();
  const find = async (input) => {
    const list = expectOk(await call("POST", "/api/maps/autocomplete", tokens.customer, { input, sessionToken: session }), `search "${input}"`);
    const first = (Array.isArray(list) ? list : list?.suggestions ?? [])[0];
    if (!first) throw new Error(`no suggestion for "${input}"`);
    // The app resolves a suggestion with PUT on the same route (packages/maps-service/src/client.ts).
    return expectOk(await call("PUT", "/api/maps/autocomplete", tokens.customer, { placeId: first.placeId, sessionToken: session }), "resolve");
  };
  pickup = await find("taxi rank");
  dropoff = await find("clinic");
  return `${pickup.formatted} → ${dropoff.formatted}`;
});
await step("customer: quote", async () => {
  const quote = expectOk(
    await call("POST", "/api/rides/quote", tokens.customer, { origin: { lat: pickup.lat, lng: pickup.lng }, destination: { lat: dropoff.lat, lng: dropoff.lng } }),
    "quote"
  );
  const sedan = quote.quotes?.find((q) => q.vehicleType === "SEDAN");
  return `${quote.distanceKm} km, sedan ${sedan ? `R${sedan.total ?? sedan.fare ?? JSON.stringify(sedan)}` : "no sedan quote"}`;
});
await step("customer: book a ride", async () => {
  ride = expectOk(
    await call("POST", "/api/rides", tokens.customer, {
      pickupAddress: pickup.formatted,
      dropoffAddress: dropoff.formatted,
      pickupLat: pickup.lat,
      pickupLng: pickup.lng,
      dropoffLat: dropoff.lat,
      dropoffLng: dropoff.lng,
      vehicleType: "SEDAN",
      paymentMethod: "CASH",
    }),
    "book"
  );
  return `ride ${ride.id}`;
});
await step("driver: go online near the pickup", async () => {
  expectOk(await call("PATCH", "/api/drivers/me", tokens.driver, { isOnline: true, currentLat: pickup.lat, currentLng: pickup.lng }), "driver online");
});
await step("driver: see the ride and accept it", async () => {
  const list = expectOk(await call("GET", "/api/rides/available", tokens.driver), "available rides");
  const items = Array.isArray(list) ? list : (list?.items ?? []);
  if (!items.some((r) => r.id === ride?.id)) throw new Error(`the driver does not see ride ${ride?.id} (${items.length} listed)`);
  expectOk(await call("PATCH", `/api/rides/${ride.id}`, tokens.driver, { status: "ACCEPTED" }), "accept");
});
for (const status of ["DRIVER_ARRIVED", "IN_PROGRESS", "COMPLETED"]) {
  await step(`driver: ride ${status}`, async () => {
    expectOk(await call("PATCH", `/api/rides/${ride.id}`, tokens.driver, { status }), status);
  });
}
await step("customer: sees the ride completed, with a fare", async () => {
  const seen = expectOk(await call("GET", `/api/rides/${ride.id}`, tokens.customer), "customer's ride");
  if (seen.status !== "COMPLETED") throw new Error(`ride is ${seen.status}`);
  return `fare R${seen.fareActual ?? seen.fareEstimate}`;
});
await step("driver: go offline", async () => {
  expectOk(await call("PATCH", "/api/drivers/me", tokens.driver, { isOnline: false }), "driver offline");
});

// ── 3. Event group trip ──────────────────────────────────────────
let event;
let request;
await step("customer: see the event and its pickup points", async () => {
  const events = expectOk(await call("GET", "/api/events"), "events");
  event = (Array.isArray(events) ? events : events?.items ?? []).find((e) => e.slug === "demo-summer-jam");
  if (!event) throw new Error("the demo event is not listed: re-seed");
  const page = expectOk(await call("GET", `/api/events/${event.slug}`), "event page");
  event = { ...event, ...page };
  const points = page.pickupPoints ?? page.pickupOptions ?? [];
  if (!points.length) throw new Error("no pickup points near the venue");
  event.points = points;
  event.point = points[0];
  const prices = Object.entries(event.point).filter(([k]) => /floor|suggest|price/i.test(k)).map(([k, v]) => `${k} ${JSON.stringify(v)}`);
  return `${points.length} pickup points; ${prices.join(", ") || "no price fields"}`;
});
await step("customer: ask for 2 seats at the suggested price", async () => {
  const price = Math.ceil(Number(event.point.price?.suggestedHigh ?? event.point.price?.floor ?? 60));
  // A customer has one request per trip; an earlier rehearsal's is cancelled first, as the app's Cancel would.
  const mine = expectOk(await call("GET", "/api/trip-requests", tokens.customer), "my trips");
  for (const old of Array.isArray(mine) ? mine : mine?.items ?? []) {
    if (["WAITING", "CONFIRMING", "BOOKED"].includes(old.status) && old.event?.title === event.title) {
      expectOk(await call("POST", `/api/trip-requests/${old.id}/cancel`, tokens.customer), "cancel an earlier request");
    }
  }
  // One request per trip (pickup point and direction). A passenger boarded on an
  // earlier run cannot ask again for that trip, so the next free one is used.
  for (const point of event.points) {
    for (const direction of ["TO_EVENT", "FROM_EVENT"]) {
      if (request) break;
      const r = await call("POST", `/api/events/${event.slug}/trip-requests`, tokens.customer, {
        pickupPointId: point.id,
        direction,
        seats: 2,
        pricePerSeat: price,
      });
      if (r.status === 409) continue;
      request = expectOk(r, "trip request");
      event.point = point;
      event.direction = direction;
    }
  }
  if (!request) {
    throw new Error(
      "the customer is already boarded on every pickup point and direction; drop ride_phone and run scripts/phone-test.ps1 again (docs/phone-testing.md, Afterwards)"
    );
  }
  return `request ${request.id}, ${event.direction} from ${event.point.name}, R${price} a seat`;
});
await step("minibus: go online and take the trip", async () => {
  expectOk(await call("PATCH", "/api/drivers/me", tokens.minibus, { isOnline: true, currentLat: event.point.lat, currentLng: event.point.lng }), "online");
  const available = expectOk(await call("GET", "/api/group-trips/available", tokens.minibus), "available trips");
  if (available.standing?.refusal) throw new Error(`operator refused: ${available.standing.refusal}`);
  const trip = (available.trips ?? []).find((t) => t.event?.title === event.title) ?? available.trips?.[0];
  if (!trip) throw new Error("the operator sees no trip");
  expectOk(await call("POST", `/api/group-trips/${trip.id}/accept`, tokens.minibus), "accept trip");
  event.tripId = trip.id;
  return `trip ${trip.id} booked`;
});
await step("customer: sees the booking and a boarding code", async () => {
  const mine = expectOk(await call("GET", "/api/trip-requests", tokens.customer), "my trips");
  const it = (Array.isArray(mine) ? mine : mine?.items ?? []).find((t) => t.id === request.id);
  if (!it || it.status !== "BOOKED") throw new Error(`request is ${it?.status ?? "missing"}`);
  if (!it.checkInCode) throw new Error("no boarding code");
  event.code = it.checkInCode;
  return `BOOKED, code ****, plate ${it.operator?.vehicle?.licensePlate ?? "hidden until 2 hours before departure"}`;
});
await step("minibus: board the passenger with the code", async () => {
  expectOk(await call("POST", `/api/group-trips/${event.tripId}/check-in`, tokens.minibus, { code: event.code }), "check in");
});
await step("minibus: go offline", async () => {
  expectOk(await call("PATCH", "/api/drivers/me", tokens.minibus, { isOnline: false }), "offline");
});

// ── Report ───────────────────────────────────────────────────────
const width = Math.max(...results.map((r) => r.step.length));
for (const r of results) console.log(`${r.result === "PASS" ? "PASS" : "FAIL"}  ${r.step.padEnd(width)}  ${r.detail}`);
console.log(`\n${results.length - failed} of ${results.length} steps passed against ${base}.`);
process.exit(failed ? 1 : 0);
