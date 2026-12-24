import { randomBytes } from "node:crypto";
import { readdirSync } from "node:fs";
import { basename } from "node:path";
import { expect } from "@jest/globals";
import { NextRequest } from "next/server";
import type { RideStatus, OrderStatus, DeliveryStatus } from "@ride/db/lifecycle";
import { encryptField } from "@ride/db/crypto";
import { createPrismaClient } from "@ride/db";
import { TERMS_VERSION } from "@ride/db/terms";
import { signAuthToken, type UserRoleName } from "@/lib/auth";
import { throwawayDatabaseUrl } from "./guard";

/**
 * Fixtures and request helpers for the integration suite.
 *
 * Every test makes the rows it needs, with values that are obviously fake:
 * names with "Test" in them, phone numbers in the unallocated +27 00 range,
 * plates and licence numbers prefixed TEST. Nothing is shared between tests, so
 * they can run in any order against a database other tests have written to.
 *
 * Two clients (ADR 0012). The route handlers use `@/lib/prisma`, which
 * setup-env.ts signs in as the API's own role, `ride_api`, so every test also
 * proves the API's grants (migration 8_db_roles) are enough for what it does.
 * Fixtures and assertions use this one, the schema owner, because a test has
 * to make rows the API itself may not (a driver, a store, an event).
 */
export const prisma = createPrismaClient({ connectionString: throwawayDatabaseUrl() });

export interface TestUser {
  userId: string;
  phone: string;
  role: UserRoleName;
  name: string;
}

function tag(): string {
  return randomBytes(4).toString("hex");
}

/** Each test file's own block of ten thousand numbers. Block 0 is left out: other tests write +27 000 000 000. */
const PHONES_PER_FILE = 10_000;
let phonesMade = 0;

/**
 * A number in +27 00…, a range no South African network allocates, that nobody else has.
 *
 * The file's place in this folder picks its block, and a counter picks the number in it, so two
 * files can never meet. A random number met one already taken now and then (#108), and one that
 * followed the clock did too: CI makes users faster than a hundred a second (#110).
 */
export function fakePhone(): string {
  const file = basename(expect.getState().testPath ?? "");
  const place = readdirSync(__dirname).filter((name) => name.endsWith(".int.test.ts")).sort().indexOf(file);
  if (place < 0) throw new Error(`fakePhone() is for the integration tests, and "${file}" is not one of them.`);
  if (phonesMade === PHONES_PER_FILE) throw new Error(`${file} has used all ${PHONES_PER_FILE} of its phone numbers.`);
  return `+2700${String((place + 1) * PHONES_PER_FILE + phonesMade++).padStart(7, "0")}`;
}

/** Someone who has signed in and, unless `terms` is false, accepted the terms of use (ADR 0021). */
export async function createUser(
  role: UserRoleName = "CUSTOMER",
  name = `Test ${role.toLowerCase()} ${tag()}`,
  { terms = true }: { terms?: boolean } = {}
): Promise<TestUser> {
  const phone = fakePhone();
  const user = await prisma.user.create({ data: {
      phone, name, role, isVerified: true,
      ...(terms ? { termsAccepted: { create: { version: TERMS_VERSION, app: "customer" } } } : {}),
    },
  });
  return { userId: user.id, phone, role, name };
}

export interface TestDriver extends TestUser {
  driverId: string;
}

export async function createDriver(
  options: { approved?: boolean; online?: boolean; vehicleApproved?: boolean | null; lat?: number; lng?: number } = {}
): Promise<TestDriver> {
  const { approved = true, online = true, vehicleApproved = true } = options;
  const user = await createUser("DRIVER", `Test Driver ${tag()}`);
  const driver = await prisma.driver.create({
    data: {
      userId: user.userId,
      licenseNumber: `TEST-LIC-${tag()}`,
      idNumberEnc: "test-ciphertext-not-real",
      idNumberHash: `test-hash-${tag()}`,
      idNumberLast4: "0000",
      isApproved: approved,
      isOnline: online,
      currentLat: options.lat ?? -26.2,
      currentLng: options.lng ?? 28.04,
      ...(vehicleApproved === null
        ? {}
        : {
            vehicle: {
              create: {
                type: "SEDAN",
                make: "Testmake",
                model: "Testmodel",
                year: 2020,
                color: "Grey",
                licensePlate: `TEST ${tag()} GP`,
                isApproved: vehicleApproved,
              },
            },
          }),
    },
  });
  return { ...user, driverId: driver.id };
}

export interface TestRider extends TestUser {
  riderId: string;
}

/**
 * A scooter rider who, by default, may work: approved, online, an approved
 * scooter, and a position a few hundred metres from the test stores.
 */
export async function createRider(
  options: { approved?: boolean; online?: boolean; vehicleApproved?: boolean | null; lat?: number | null; lng?: number | null } = {}
): Promise<TestRider> {
  const { approved = true, online = true, vehicleApproved = true } = options;
  const user = await createUser("RIDER", `Test Rider ${tag()}`);
  const rider = await prisma.rider.create({
    data: {
      userId: user.userId,
      isApproved: approved,
      isOnline: online,
      currentLat: options.lat === undefined ? -26.203 : options.lat,
      currentLng: options.lng === undefined ? 28.043 : options.lng,
      ...(vehicleApproved === null
        ? {}
        : {
            vehicle: {
              create: {
                type: "SCOOTER",
                make: "Testmake",
                model: "Testscooter",
                year: 2022,
                color: "Red",
                licensePlate: `TEST ${tag()} GP`,
                isApproved: vehicleApproved,
              },
            },
          }),
    },
  });
  return { ...user, riderId: rider.id };
}

/** The handover code every fixture order carries. */
export const TEST_HANDOVER_CODE = "4321";

export interface TestStore {
  merchant: TestUser & { merchantId: string };
  storeId: string;
}

export async function createStore(
  options: {
    approved?: boolean;
    open?: boolean;
    minimumOrder?: string;
    /** Puts the store in a new complex centred on the store. */
    complex?: { radiusKm?: number; fee?: string; active?: boolean };
  } = {}
): Promise<TestStore> {
  const user = await createUser("MERCHANT", `Test Merchant ${tag()}`);
  const merchant = await prisma.merchant.create({ data: { userId: user.userId, isApproved: true } });
  const complex = options.complex
    ? await prisma.complex.create({
        data: {
          name: `Test Complex ${tag()}`,
          slug: `test-complex-${tag()}`,
          address: "1 Test Mall Road, Fakecity",
          lat: -26.2,
          lng: 28.04,
          deliveryRadiusKm: options.complex.radiusKm ?? 5,
          deliveryFee: options.complex.fee ?? "18.00",
          isActive: options.complex.active ?? true,
        },
      })
    : null;
  const store = await prisma.store.create({
    data: {
      merchantId: merchant.id,
      ...(complex ? { complexId: complex.id } : {}),
      name: `Test Spaza ${tag()}`,
      phone: fakePhone(),
      address: "Shop 1, Testville Plaza, Fakecity",
      lat: -26.2,
      lng: 28.04,
      isApproved: options.approved ?? true,
      isOpen: options.open ?? true,
      deliveryFee: "15.00",
      minimumOrder: options.minimumOrder ?? "0",
      categories: { create: { name: "Test Category" } },
    },
    include: { categories: true },
  });
  return { merchant: { ...user, merchantId: merchant.id }, storeId: store.id };
}

export async function createProduct(storeId: string, options: { price?: string; stock?: number | null; available?: boolean } = {}) {
  const category = await prisma.storeCategory.findFirst({ where: { storeId } });
  return prisma.product.create({
    data: {
      storeId,
      categoryId: category?.id,
      name: `Test Product ${tag()}`,
      price: options.price ?? "10.00",
      stock: options.stock === undefined ? null : options.stock,
      isAvailable: options.available ?? true,
    },
  });
}

export async function createRide(
  customerId: string,
  options: {
    status?: RideStatus;
    driverId?: string | null;
    pickupAddress?: string;
    passengers?: number;
    fareEstimate?: string;
    pickupNote?: string;
    vehicleType?: string;
  } = {}
) {
  return prisma.ride.create({
    data: {
      passengers: options.passengers ?? 1,
      pickupNote: options.pickupNote ?? null,
      customerId,
      driverId: options.driverId ?? null,
      status: options.status ?? "REQUESTED",
      pickupAddress: options.pickupAddress ?? "12 Test Street, Testville, Fakecity",
      pickupLat: -26.21,
      pickupLng: 28.05,
      dropoffAddress: "1 Other Test Road, Elsewhere, Fakecity",
      dropoffLat: -26.25,
      dropoffLng: 28.1,
      fareEstimate: options.fareEstimate ?? "85.50",
      distanceKm: 9.4,
      durationMinutes: 18,
      vehicleType: options.vehicleType ?? "SEDAN",
    },
  });
}

export async function createOrder(
  customerId: string,
  storeId: string,
  options: { status?: OrderStatus; riderId?: string | null; deliveryStatus?: DeliveryStatus } = {}
) {
  const product = await createProduct(storeId);
  return prisma.order.create({
    data: {
      customerId,
      storeId,
      status: options.status ?? "PENDING",
      subtotal: "10.00",
      deliveryFee: "15.00",
      total: "25.00",
      deliveryAddress: "12 Test Street, Testville, Fakecity",
      deliveryLat: -26.21,
      deliveryLng: 28.05,
      items: { create: { productId: product.id, quantity: 1, unitPrice: "10.00", totalPrice: "10.00" } },
      delivery: {
        create: {
          riderId: options.riderId ?? null,
          status: options.deliveryStatus ?? (options.riderId ? "ASSIGNED" : "PENDING"),
          handoverCodeEnc: encryptField(TEST_HANDOVER_CODE),
        },
      },
    },
    include: { delivery: true },
  });
}

/** A request as the app would send it, signed for `user` when one is given. */
export function request(
  method: string,
  path: string,
  options: { user?: Pick<TestUser, "userId" | "phone" | "role">; body?: unknown } = {}
): NextRequest {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (options.user) {
    headers.authorization = `Bearer ${signAuthToken({
      userId: options.user.userId,
      phone: options.user.phone,
      role: options.user.role,
    })}`;
  }
  return new NextRequest(`http://localhost${path}`, {
    method,
    headers,
    ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
}

type Handler = (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;

export interface CallResult {
  status: number;
  // The parsed JSON body. Typed loosely on purpose: the tests probe shapes,
  // including shapes the old code returned.
  body: { success?: boolean; data?: unknown; error?: string } & Record<string, unknown>;
  text: string;
}

/** Calls a route handler in-process, as Next.js would. */
export async function call(handler: Handler, req: NextRequest, params: Record<string, string> = {}): Promise<CallResult> {
  const res = await handler(req, { params: Promise.resolve(params) });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : {}, text };
}

/** The `data` of a response, as a record. */
export function data(result: CallResult): Record<string, unknown> {
  return (result.body.data ?? {}) as Record<string, unknown>;
}

/** The `items` of a paginated response. */
export function items(result: CallResult): Record<string, unknown>[] {
  return ((result.body.data as { items?: unknown[] } | undefined)?.items ?? []) as Record<string, unknown>[];
}

/** Waits for a fire-and-forget side effect, such as the new-ride push. */
export async function eventually(check: () => boolean, timeoutMs = 3000): Promise<void> {
  const start = Date.now();
  while (!check()) {
    if (Date.now() - start > timeoutMs) throw new Error("Timed out waiting for a background effect");
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

export async function auditRows(entityId: string) {
  return prisma.auditLog.findMany({ where: { entityId }, orderBy: { createdAt: "asc" } });
}

// ─── Events and group trips ───────────────────────────────────

/** A venue at the test coordinates, with an agreement on file. */
export async function createVenue() {
  return prisma.venue.create({
    data: {
      name: `Test Venue ${tag()}`,
      slug: `test-venue-${tag()}`,
      kind: "HALL",
      address: "1 Test Hall Road, Testville, Fakecity",
      lat: -26.2,
      lng: 28.04,
      contactName: "Test Contact",
      contactPhone: fakePhone(),
      agreementAt: new Date(),
    },
  });
}

/** A published event starting in `daysAhead` days, with a stand-in poster. */
export async function createEvent(
  options: { status?: "DRAFT" | "PUBLISHED" | "CANCELLED"; daysAhead?: number; poster?: boolean } = {}
) {
  const venue = await createVenue();
  const admin = await createUser("ADMIN");
  const poster = options.poster ?? true;
  const startsAt = new Date(Date.now() + (options.daysAhead ?? 7) * 86_400_000);
  return prisma.event.create({
    data: {
      venueId: venue.id,
      title: `Test Event ${tag()}`,
      slug: `test-event-${tag()}`,
      description: "A test event.",
      startsAt,
      endsAt: new Date(startsAt.getTime() + 5 * 3_600_000),
      status: options.status ?? "PUBLISHED",
      publishedAt: options.status === "DRAFT" ? null : new Date(),
      createdById: admin.userId,
      ...(poster
        ? { posterBytes: Buffer.from([0x89, 0x50, 0x4e, 0x47]), posterType: "image/png", posterSha256: `test-sha-${tag()}` }
        : {}),
    },
    include: { venue: true },
  });
}

/** A pickup point about 11 km from the test venue (floor R20 a seat). */
export async function createPickupPoint(options: { lat?: number; lng?: number; active?: boolean } = {}) {
  return prisma.pickupPoint.create({
    data: {
      name: `Test Taxi Rank ${tag()}`,
      address: "Test Rank, Fakecity",
      lat: options.lat ?? -26.3,
      lng: options.lng ?? 28.04,
      isActive: options.active ?? true,
    },
  });
}

export const OPERATOR_DOCUMENT_KINDS = ["DRIVING_PERMIT", "OPERATING_LICENCE", "VEHICLE_LICENCE", "INSURANCE"] as const;

/**
 * A group-trip operator: an approved driver with an approved minibus (15 seats)
 * and, by default, every document verified by an admin.
 */
export async function createOperator(options: { verified?: boolean; seats?: number } = {}): Promise<TestDriver> {
  const driver = await createDriver({ vehicleApproved: null });
  await prisma.vehicle.create({
    data: {
      driverId: driver.driverId,
      type: "MINIBUS",
      make: "Testmake",
      model: "Testbus",
      year: 2019,
      color: "White",
      licensePlate: `TEST ${tag()} GP`,
      seats: options.seats ?? 15,
      isApproved: true,
    },
  });
  if (options.verified ?? true) {
    await prisma.operatorDocument.createMany({
      data: OPERATOR_DOCUMENT_KINDS.map((kind) => ({
        userId: driver.userId,
        kind,
        referenceEnc: encryptField(`TEST-${kind}`),
        referenceLast4: "TEST",
        status: "VERIFIED" as const,
        verifiedAt: new Date(),
      })),
    });
  }
  return driver;
}
