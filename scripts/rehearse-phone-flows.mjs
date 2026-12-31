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
 *     online, accepts, arrives, starts and completes. Then a ride for two people from
 *     the phone's position (R1, R2): the pickup named from GPS, a point with no name
 *     kept as it is, the driver giving the group discount, and the customer seeing
 *     the discounted amount as soon as the ride is accepted.
 *  3. Event: a customer asks for seats on the demo event's trip; the minibus
 *     operator takes it; the operator boards the passenger with their code.
 *  4. Errands (R9, R10): a shopping list bought by the demo rider as a shopper and
 *     delivered with the customer's code, and a pharmacy order with a question for the
 *     pharmacist (the pharmacist's own steps are in the portal).
 *
 * Each run creates new orders, rides and trip requests. Re-seed for a clean slate.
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
  agent: "+27820000007",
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
 * tokens are kept between runs in the system's temporary folder, per API address.
 * They are throwaway development tokens; delete the file to start fresh.
 */
const { tmpdir } = await import("node:os");
const { readFileSync, writeFileSync } = await import("node:fs");
const { join } = await import("node:path");
const cacheFile = join(tmpdir(), `ride-rehearsal-${host.replace(/[^a-z0-9.]/gi, "_")}.json`);
let refreshCache = {};
try {
  refreshCache = JSON.parse(readFileSync(cacheFile, "utf8"));
} catch {
  refreshCache = {};
}
function remember(role, session) {
  if (session?.refreshToken) {
    refreshCache[role] = session.refreshToken;
    writeFileSync(cacheFile, JSON.stringify(refreshCache));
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

// Everyone but the store owner uses an app, and an app asks for the terms before anything else (ADR 0021).
await step("everyone in an app: read the terms and agree", async () => {
  let version;
  for (const role of Object.keys(PHONES).filter((r) => r !== "merchant")) {
    const terms = expectOk(await call("GET", "/api/terms", tokens[role]), `terms for ${role}`);
    version = terms.version;
    if (terms.accepted) continue;
    const app = role === "customer" ? "customer" : "driver";
    const now = expectOk(await call("POST", "/api/terms", tokens[role], { version, app }), `agree as ${role}`);
    if (!now.accepted) throw new Error(`${role} agreed, and is still asked`);
  }
  return `version ${version}`;
});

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
  // The fee grows with the items (backlog R4): checkout asks the server for it first.
  const feeQuote = expectOk(
    await call("POST", `/api/stores/${store.id}/delivery-fee`, tokens.customer, { items: quantity, lat: at.lat, lng: at.lng }),
    "delivery fee quote"
  );
  order = expectOk(
    await call("POST", "/api/orders", tokens.customer, {
      storeId: store.id,
      items: [{ productId: product.id, quantity }],
      deliveryAddress: "TEST Home A (rehearsal)",
      shownDeliveryFee: feeQuote.fee,
      deliveryLat: at.lat,
      deliveryLng: at.lng,
      paymentMethod: "CASH",
    }),
    "place the order"
  );
  // The order charges what checkout quoted, and the quote is the store's fee × items × (1 − discount),
  // plus the distance, with the approved steps (40% for two items, 5% more each, up to 60%) unless the setting was changed.
  const base = Number(page.deliveryFee);
  const discount = quantity <= 1 ? 0 : Math.min(60, 40 + 5 * (quantity - 2));
  const expected = (Math.round(base * 100 * quantity * (100 - discount) / 100) / 100 + Number(feeQuote.distanceFee)).toFixed(2);
  if (Number(order.deliveryFee).toFixed(2) !== feeQuote.fee) {
    throw new Error(`the order charged R${order.deliveryFee} for delivery; checkout quoted R${feeQuote.fee}`);
  }
  if (feeQuote.fee !== expected) {
    throw new Error(`delivery is R${feeQuote.fee} for ${quantity} items at R${base}; the approved steps give R${expected}`);
  }
  return `order ${order.id}, ${quantity} x ${product.name}, delivery R${base} x ${quantity}, ${discount}% off = R${feeQuote.fee}`;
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

await step("customer: report the driver, block them, and undo it", async () => {
  const sent = await call("POST", `/api/rides/${ride.id}/report`, tokens.customer, { category: "OTHER", note: "TEST report from the rehearsal" });
  const mine = expectOk(await call("GET", "/api/reports/mine", tokens.customer), "my reports");
  if (!sent.ok || !mine.some((r) => r.rideId === ride.id && r.status === "RECEIVED")) throw new Error(sent.error ?? "the report is not in my reports");
  expectOk(await call("POST", "/api/blocks", tokens.customer, { job: "RIDE", id: ride.id }), "block");
  const people = expectOk(await call("GET", "/api/blocks", tokens.customer), "blocked people");
  if (people.length === 0) throw new Error("the block is not in Blocked people");
  for (const p of people) expectOk(await call("POST", `/api/blocks/${p.id}/end`, tokens.customer), "unblock");
  return `"${people[0].name}" blocked and unblocked`;
});

// ── 2b. A ride for two, from the phone's position (R1, R2) ───────
let groupRide;
let gpsPickup;
await step("customer: use my current location", async () => {
  // A phone standing a few metres from the place the first ride started from.
  const here = { lat: Number((pickup.lat + 0.0003).toFixed(6)), lng: pickup.lng };
  gpsPickup = expectOk(await call("POST", "/api/maps/reverse-geocode", tokens.customer, here), "reverse geocode");
  if (!gpsPickup.named) throw new Error(`no name for a point next to ${pickup.formatted}`);
  return gpsPickup.formatted;
});
await step("customer: a point with no name is kept, not refused", async () => {
  // Far from every stand-in place: an unlabelled street (only the stand-in is sure to have no name here).
  const far = { lat: Number((pickup.lat - 0.3).toFixed(6)), lng: pickup.lng };
  const named = expectOk(await call("POST", "/api/maps/reverse-geocode", tokens.customer, far), "reverse geocode");
  if (named.lat !== far.lat || named.lng !== far.lng) throw new Error("the point was moved");
  return named.named ? `named ${named.formatted} (a real Maps key)` : named.formatted;
});
await step("customer: book a sedan for 2 people with a note", async () => {
  groupRide = expectOk(
    await call("POST", "/api/rides", tokens.customer, {
      pickupAddress: gpsPickup.formatted,
      pickupLat: gpsPickup.lat,
      pickupLng: gpsPickup.lng,
      pickupNote: "Blue gate next to the spaza (rehearsal)",
      dropoffAddress: dropoff.formatted,
      dropoffLat: dropoff.lat,
      dropoffLng: dropoff.lng,
      vehicleType: "SEDAN",
      paymentMethod: "CASH",
      passengers: 2,
    }),
    "book for two"
  );
  const perPerson = groupRide.fareBreakdown?.perPerson;
  if (groupRide.passengers !== 2) throw new Error(`booked for ${groupRide.passengers}`);
  if (Math.abs(Number(groupRide.fareEstimate) - perPerson * 2) > 0.011) {
    throw new Error(`R${groupRide.fareEstimate} is not twice R${perPerson}`);
  }
  return `R${perPerson} × 2 = R${groupRide.fareEstimate}`;
});
await step("driver: sees 2 people and accepts with the group discount", async () => {
  expectOk(await call("PATCH", "/api/drivers/me", tokens.driver, { isOnline: true, currentLat: gpsPickup.lat, currentLng: gpsPickup.lng }), "driver online");
  const list = expectOk(await call("GET", "/api/rides/available", tokens.driver), "available rides");
  const items = Array.isArray(list) ? list : (list?.items ?? []);
  const seen = items.find((r) => r.id === groupRide?.id);
  if (!seen) throw new Error(`the driver does not see ride ${groupRide?.id}`);
  if (seen.passengers !== 2 || !seen.groupDiscount) throw new Error("the card does not say 2 people with a discount to offer");
  expectOk(await call("PATCH", `/api/rides/${groupRide.id}`, tokens.driver, { status: "ACCEPTED", groupDiscount: true }), "accept");
  return `${seen.groupDiscount.percent}% off: R${seen.fareEstimate} → R${seen.groupDiscount.payable}`;
});
await step("customer: sees the discounted amount as soon as it is accepted", async () => {
  const seen = expectOk(await call("GET", `/api/rides/${groupRide.id}`, tokens.customer), "customer's ride");
  const due = seen.amountDue;
  if (seen.status !== "ACCEPTED" || !due || due.discount <= 0) throw new Error(`no discount shown (${JSON.stringify(due)})`);
  if (seen.pickupNote !== "Blue gate next to the spaza (rehearsal)") throw new Error("the note was lost");
  return `pays R${due.payable} (was R${due.fare}, ${due.discountPercent}% off)`;
});
await step("driver: arrives, starts and completes the ride for two", async () => {
  for (const status of ["DRIVER_ARRIVED", "IN_PROGRESS", "COMPLETED"]) {
    expectOk(await call("PATCH", `/api/rides/${groupRide.id}`, tokens.driver, { status }), status);
  }
  const seen = expectOk(await call("GET", `/api/rides/${groupRide.id}`, tokens.customer), "customer's ride");
  if (Number(seen.fareActual) !== seen.amountDue.payable) throw new Error(`charged R${seen.fareActual}, not R${seen.amountDue.payable}`);
  return `fare R${seen.fareActual}`;
});
await step("driver: go offline again", async () => {
  expectOk(await call("PATCH", "/api/drivers/me", tokens.driver, { isOnline: false }), "driver offline");
});

// ── 3. Event group trip ──────────────────────────────────────────
// The rides before it use most of a minute's calls, and the API allows 60 a minute from one address.
console.log("  (events: waiting a minute so the rate limit starts afresh)");
await sleep(61_000);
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
  if (!request) throw new Error("every pickup point and direction already has a request from this customer: re-seed");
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

// ── 4. Errands (R9, R10, ADR 0017) ──────────────────────────────
// A shopping list across two Demo Junction shops, bought by the demo Errand Agent, the
// deposit and the rest confirmed by the shopper (we never hold the money), delivered through
// the ordinary delivery flow. Then a pharmacy order: its text and the question go to the
// pharmacist only; the pharmacist's own steps are in the portal, so the order is cancelled
// here, before any deposit.
// The section makes about 35 calls; it starts on a fresh minute so the API's per-address limit
// (60 a minute) does not refuse a step because the sections before it ran fast.
console.log("  (errands: waiting a minute so the rate limit starts afresh)");
await sleep(61_000);
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
let errand;
await step("customer: send a shopping list across two shops", async () => {
  for (const old of expectOk(await call("GET", "/api/errands", tokens.customer), "errands")) {
    if (old.status === "REQUESTED" || old.status === "ACCEPTED") await call("POST", `/api/errands/${old.id}/cancel`, tokens.customer);
  }
  const stores = expectOk(await call("GET", "/api/stores", tokens.customer), "stores");
  const shops = stores.filter((s) => s.complex?.id && s.complex.id === stores.find((x) => x.id === "store-mamas-kitchen")?.complex?.id);
  if (shops.length < 2) throw new Error("the demo complex has fewer than two shops");
  const complexId = shops[0].complex.id;
  const items = [
    { storeId: shops[0].id, name: "TEST bread (rehearsal)", quantity: 2 },
    { storeId: shops[1].id, name: "TEST socks (rehearsal)", quantity: 1 },
  ];
  const at = { lat: shops[0].lat + 0.004, lng: shops[0].lng + 0.004 };
  const quote = expectOk(await call("POST", "/api/errands/quote", tokens.customer, { complexId, items, ...at }), "quote");
  if (!quote.notice?.startsWith("An estimate from our last records")) throw new Error("the estimate's notice is missing");
  errand = expectOk(
    await call("POST", "/api/errands", tokens.customer, { kind: "SHOPPER", complexId, items, shownDeliveryFee: quote.deliveryFee, deliveryAddress: "TEST Home A (rehearsal)", deliveryLat: at.lat, deliveryLng: at.lng }),
    "send the list"
  );
  return `errand ${errand.id}, estimate R${quote.goodsEstimate}, ${quote.unpricedLines.length} without a price, shopper fee R${quote.shopperFee}`;
});
await step("agent: save the bank account and take the list", async () => {
  expectOk(
    await call("PUT", "/api/shopper/account", tokens.agent, { bank: "TEST Bank", accountHolder: "TEST Shopper", accountNumber: "000000000002", branchCode: "000000" }),
    "save account"
  );
  const waiting = expectOk(await call("GET", "/api/errands/available", tokens.agent), "lists waiting");
  if (!waiting.some((e) => e.id === errand.id)) throw new Error("the shopper does not see the list");
  if (JSON.stringify(waiting).includes("TEST Home A")) throw new Error("the shopper sees the customer's address before taking the list");
  errand = expectOk(await call("POST", `/api/errands/${errand.id}/accept`, tokens.agent), "take the list");
});
await step("agent: price what we have no record for, so the deposit is never R0", async () => {
  const lines = errand.stores.flatMap((s) => s.items);
  const unpriced = lines.filter((i) => i.estimate === null);
  if (unpriced.length > 0) {
    if (errand.deposit.due !== null) throw new Error("a deposit was worked out before every item had a price");
    const early = await call("POST", `/api/errands/${errand.id}/deposit`, tokens.agent);
    if (early.status !== 409) throw new Error(`confirming a deposit nobody has worked out got ${early.status}, not 409`);
  }
  for (const line of unpriced) {
    errand = expectOk(await call("PATCH", `/api/errands/${errand.id}/items/${line.id}`, tokens.agent, { action: "PRICE", price: 40 }), "price an item");
  }
  if (!(Number(errand.deposit.due) > 0)) throw new Error(`the deposit is R${errand.deposit.due}`);
  return `${unpriced.length} priced by the agent, deposit R${errand.deposit.due}`;
});
await step("customer: sees the shopper's account for the deposit", async () => {
  const seen = expectOk(await call("GET", `/api/errands/${errand.id}`, tokens.customer), "errand");
  if (seen.payee?.accountNumber !== "000000000002") throw new Error("the customer cannot see where to pay the deposit");
  return `deposit R${seen.deposit.due} to ${seen.payee.reference}`;
});
await step("agent: confirm the deposit, tick one item, ask about the other", async () => {
  expectOk(await call("POST", `/api/errands/${errand.id}/deposit`, tokens.agent), "confirm deposit");
  const [first, second] = errand.stores.flatMap((s) => s.items);
  expectOk(await call("PATCH", `/api/errands/${errand.id}/items/${first.id}`, tokens.agent, { action: "FOUND", pricePaid: 37.98 }), "found");
  expectOk(await call("PATCH", `/api/errands/${errand.id}/items/${second.id}`, tokens.agent, { action: "ASK", question: "No grey; take black?" }), "ask");
});
await step("customer: answers the substitution question", async () => {
  const second = errand.stores.flatMap((s) => s.items)[1];
  expectOk(await call("PATCH", `/api/errands/${errand.id}/items/${second.id}`, tokens.customer, { action: "ANSWER", answer: "Yes, black" }), "answer");
});
await step("agent: tick the rest, photograph both slips, pack", async () => {
  const second = errand.stores.flatMap((s) => s.items)[1];
  expectOk(await call("PATCH", `/api/errands/${errand.id}/items/${second.id}`, tokens.agent, { action: "FOUND", pricePaid: 49.99 }), "found");
  for (const store of errand.stores) {
    expectOk(await call("POST", `/api/errands/${errand.id}/slips`, tokens.agent, { storeId: store.storeId, image: PNG }), "slip");
  }
  errand = expectOk(await call("POST", `/api/errands/${errand.id}/pack`, tokens.agent), "pack");
  return errand.status;
});
await step("rider: deliver the bags with the customer's code", async () => {
  const shop = errand.stores[0];
  const store0 = (expectOk(await call("GET", "/api/stores", tokens.customer), "stores")).find((s) => s.id === shop.storeId);
  expectOk(await call("PATCH", "/api/riders/me", tokens.rider, { isOnline: true, currentLat: store0.lat, currentLng: store0.lng }), "online");
  const list = expectOk(await call("GET", "/api/deliveries/available", tokens.rider), "available deliveries");
  const items = Array.isArray(list) ? list : (list?.items ?? []);
  const seen = expectOk(await call("GET", `/api/errands/${errand.id}`, tokens.customer), "errand");
  const job = items.find((d) => d.id === seen.delivery?.id);
  if (!job) throw new Error("the rider sees no delivery for the errand");
  expectOk(await call("POST", `/api/deliveries/${job.id}/accept`, tokens.rider), "accept");
  for (const status of ["PICKED_UP", "EN_ROUTE"]) expectOk(await call("PATCH", `/api/deliveries/${job.id}/status`, tokens.rider, { status }), status);
  const code = seen.delivery?.handoverCode;
  if (!code) throw new Error("the customer cannot see a handover code");
  expectOk(await call("PATCH", `/api/deliveries/${job.id}/status`, tokens.rider, { status: "DELIVERED", handoverCode: code }), "delivered");
  const after = expectOk(await call("GET", `/api/errands/${errand.id}`, tokens.customer), "errand after");
  if (after.status !== "DELIVERED") throw new Error(`the errand is ${after.status}, not DELIVERED`);
  if (after.payee === null) throw new Error("the customer cannot see where to pay the rest");
  return `errand DELIVERED; balance R${after.balanceDue} at the door`;
});
await step("agent: confirm the rest; rider: go offline", async () => {
  expectOk(await call("POST", `/api/errands/${errand.id}/balance`, tokens.agent), "confirm the rest");
  const settled = expectOk(await call("GET", `/api/errands/${errand.id}`, tokens.customer), "errand once paid");
  if (settled.payee !== null) throw new Error("the customer still sees the agent's account once everything is paid");
  expectOk(await call("PATCH", "/api/riders/me", tokens.rider, { isOnline: false }), "offline");
  const asRider = await call("GET", "/api/errands/available", tokens.rider);
  if (asRider.status !== 403) throw new Error(`a scooter rider listing errands got ${asRider.status}, not 403`);
});
await step("customer: pharmacy order, a question to the pharmacist, then cancel", async () => {
  const config = expectOk(await call("GET", "/api/errands/config", tokens.customer), "config");
  if (!config.pharmacy) throw new Error("no partner pharmacy: was the database seeded?");
  if (!config.prescriptionsAccepted) throw new Error("prescriptions are off; the owner decided the pharmacy takes them from the start");
  const order = expectOk(
    await call("POST", "/api/errands", tokens.customer, { kind: "PHARMACY", request: "TEST cough syrup (rehearsal)", deliveryAddress: "TEST Home A (rehearsal)", deliveryLat: -26.2, deliveryLng: 28.04 }),
    "send the order"
  );
  expectOk(await call("POST", `/api/errands/${order.id}/messages`, tokens.customer, { message: "TEST question for the pharmacist" }), "ask");
  const chat = expectOk(await call("GET", `/api/errands/${order.id}/messages`, tokens.customer), "chat");
  const riderView = await call("GET", `/api/errands/${order.id}`, tokens.rider);
  if (riderView.status !== 404) throw new Error(`a rider reading the pharmacy order got ${riderView.status}, not 404`);
  expectOk(await call("POST", `/api/errands/${order.id}/cancel`, tokens.customer), "cancel");
  return `${chat.messages.length} message to the pharmacist; "${chat.statusLine}"`;
});

// ── Report ───────────────────────────────────────────────────────
const width = Math.max(...results.map((r) => r.step.length));
for (const r of results) console.log(`${r.result === "PASS" ? "PASS" : "FAIL"}  ${r.step.padEnd(width)}  ${r.detail}`);
console.log(`\n${results.length - failed} of ${results.length} steps passed against ${base}.`);
process.exit(failed ? 1 : 0);
