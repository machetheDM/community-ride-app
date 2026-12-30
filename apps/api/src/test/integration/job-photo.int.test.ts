import { afterAll, beforeAll, beforeEach, describe, expect, it } from "@jest/globals";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { LocalDiskPhotoStore, newProfilePhotoKey } from "@ride/db/photo-store";
import { GET as jobPhotoRoute } from "@/app/api/job-photo/route";
import { DELETE as removeRoute, PUT as setRoute } from "@/app/api/users/photo/route";
import { GET as standingRoute } from "@/app/api/users/photo/standing/route";
import { setPhotoStoreForTests } from "@/lib/photo-store";
import { ownPhotoWaiting, photosWaitingFor } from "../../../../merchant-portal/src/lib/profile-photos";
import { portalClient, shopper } from "./errand-helpers";
import { call, createDriver, createOrder, createRide, createRider, createStore, createUser, data, prisma, request, type TestUser } from "./helpers";
import { jpeg } from "./photo-helpers";

/**
 * The people on a running job see each other's checked photo, and nobody else does (the owner's
 * decision, 29 December 2026; threat model PP-1, PP-6 to PP-8). The API runs as `ride_api`, the
 * admin's check as `ride_portal`.
 */

const root = mkdtempSync(path.join(tmpdir(), "ride-job-photo-it-"));
const portal = portalClient();
let admin: TestUser;

const add = (user: TestUser, mark: number, forJobs: boolean | undefined = true) =>
  call(setRoute, request("PUT", "/api/users/photo", { user, body: { image: jpeg(mark).toString("base64"), ...(forJobs === undefined ? {} : { forJobs }) } }));
const see = (user: TestUser | undefined, query: string) => jobPhotoRoute(request("GET", `/api/job-photo?${query}`, { user }), { params: Promise.resolve({}) });
const standing = async (user: TestUser) => data(await call(standingRoute, request("GET", "/api/users/photo/standing", { user })));
const keyOf = async (user: TestUser) => (await prisma.user.findUniqueOrThrow({ where: { id: user.userId } })).avatar!;

async function decide(user: TestUser, approve: boolean, { by = admin, key, reason = "NOT_CLEAR" }: { by?: TestUser; key?: string; reason?: string | null } = {}) {
  const photo = key ?? (await keyOf(user));
  const rows = await portal.$queryRaw<{ done: boolean }[]>`
    SELECT ride.check_profile_photo(${by.userId}, ${user.userId}, ${photo}, ${approve}, ${approve ? null : reason}) AS done`;
  return rows[0].done;
}
/** A photo our team has approved. */
async function shown<T extends TestUser>(user: T, mark: number): Promise<T> {
  expect((await add(user, mark)).status).toBe(200);
  expect(await decide(user, true)).toBe(true);
  return user;
}
/** Which drawn picture came back: `jpeg(mark)` ends with its mark. */
const markIn = async (res: Response) => Buffer.from(await res.arrayBuffer()).at(-5);

beforeAll(async () => {
  setPhotoStoreForTests(new LocalDiskPhotoStore(root, { NODE_ENV: "test" }));
  admin = await createUser("ADMIN");
});
beforeEach(() => prisma.rateCounter.deleteMany({}).then(() => undefined));
afterAll(async () => {
  setPhotoStoreForTests(undefined);
  rmSync(root, { recursive: true, force: true });
  await portal.$disconnect();
  await prisma.$disconnect();
});

describe("on a ride", () => {
  it("each side sees the other's photo while it runs, and not before or after", async () => {
    const customer = await shown(await createUser(), 1);
    const driver = await shown(await createDriver(), 2);
    const ride = await createRide(customer.userId, { status: "ACCEPTED", driverId: driver.driverId });
    const q = `job=RIDE&id=${ride.id}`;

    const res = await see(customer, q);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(await markIn(res)).toBe(2);
    expect(await markIn(await see(driver, q))).toBe(1);

    for (const status of ["COMPLETED", "CANCELLED"] as const) {
      await prisma.ride.update({ where: { id: ride.id }, data: { status } });
      for (const viewer of [customer, driver]) expect((await see(viewer, q)).status).toBe(204);
    }
  });

  it("nobody outside it does, and the attempt is recorded", async () => {
    const customer = await shown(await createUser(), 1);
    const driver = await shown(await createDriver(), 2);
    const ride = await createRide(customer.userId, { status: "ACCEPTED", driverId: driver.driverId });
    const waiting = await createRide(customer.userId, { status: "REQUESTED" });
    const [stranger, rival, outsider] = [await createUser(), await createDriver(), await createUser("ADMIN")];

    // An admin uses the apps like anybody else: the role opens no job they are not on.
    for (const viewer of [stranger, rival, outsider]) expect((await see(viewer, `job=RIDE&id=${ride.id}`)).status).toBe(404);
    // A driver reading the waiting list has no part in the job yet.
    expect((await see(rival, `job=RIDE&id=${waiting.id}`)).status).toBe(404);
    expect((await see(undefined, `job=RIDE&id=${ride.id}`)).status).toBe(401);
    for (const viewer of [stranger, outsider]) {
      expect(await prisma.auditLog.findMany({ where: { actorUserId: viewer.userId } })).toEqual([
        expect.objectContaining({ action: "profile.photo.read.refused", detail: expect.objectContaining({ job: "RIDE", id: ride.id }) }),
      ]);
    }
  });

  it.each(["MERCHANT", "ADMIN"] as const)("a %s who rides as a customer is one side of it like anybody else", async (role) => {
    const customer = await shown(await createUser(role), 1);
    const driver = await shown(await createDriver(), 2);
    const ride = await createRide(customer.userId, { status: "ACCEPTED", driverId: driver.driverId });
    expect(await markIn(await see(customer, `job=RIDE&id=${ride.id}`))).toBe(2);
    expect(await markIn(await see(driver, `job=RIDE&id=${ride.id}`))).toBe(1);
  });

  it("a block either way, or a suspended account, ends it", async () => {
    const customer = await shown(await createUser(), 1);
    const driver = await shown(await createDriver(), 2);
    const ride = await createRide(customer.userId, { status: "ACCEPTED", driverId: driver.driverId });
    const q = `job=RIDE&id=${ride.id}`;
    const block = await prisma.userBlock.create({ data: { blockerUserId: customer.userId, blockedUserId: driver.userId, about: "DRIVER" } });
    for (const viewer of [customer, driver]) expect((await see(viewer, q)).status).toBe(204);
    await prisma.userBlock.update({ where: { id: block.id }, data: { endedAt: new Date() } });
    expect((await see(customer, q)).status).toBe(200);
    await prisma.user.update({ where: { id: driver.userId }, data: { isActive: false } });
    expect((await see(customer, q)).status).toBe(204);
  });
});

describe("on an order and an errand", () => {
  it("the customer and the rider see each other while it is delivered; the shop has no face", async () => {
    const customer = await shown(await createUser(), 1);
    const rider = await shown(await createRider(), 2);
    const { storeId } = await createStore();
    const order = await createOrder(customer.userId, storeId, { status: "OUT_FOR_DELIVERY", riderId: rider.riderId, deliveryStatus: "EN_ROUTE" });
    expect(await markIn(await see(customer, `job=ORDER&id=${order.id}&about=RIDER`))).toBe(2);
    expect(await markIn(await see(rider, `job=ORDER&id=${order.id}&about=CUSTOMER`))).toBe(1);
    expect((await see(customer, `job=ORDER&id=${order.id}&about=STORE`)).status).toBe(204);
    expect((await see(customer, `job=ORDER&id=${order.id}`)).status).toBe(400);
    await prisma.delivery.update({ where: { orderId: order.id }, data: { status: "DELIVERED" } });
    expect((await see(customer, `job=ORDER&id=${order.id}&about=RIDER`)).status).toBe(204);
  });

  it("the customer and the Errand Agent do until it is over; the pharmacy has no face", async () => {
    const customer = await shown(await createUser(), 1);
    const agent = await shown(await shopper(), 3);
    const { storeId } = await createStore();
    const errand = await prisma.errand.create({
      data: {
        kind: "SHOPPER", status: "ACCEPTED", customerId: customer.userId, payeeUserId: agent.userId, pickupStoreId: storeId,
        deliveryAddress: "1 Test Street", deliveryLat: -26.2, deliveryLng: 28, deliveryFee: "15", orderLimit: "600", depositPercent: 50,
      },
    });
    const [forCustomer, forAgent] = [`job=ERRAND&id=${errand.id}&about=PAYEE`, `job=ERRAND&id=${errand.id}&about=CUSTOMER`];
    expect(await markIn(await see(customer, forCustomer))).toBe(3);
    expect(await markIn(await see(agent, forAgent))).toBe(1);
    await prisma.errand.update({ where: { id: errand.id }, data: { kind: "PHARMACY" } });
    expect((await see(customer, forCustomer)).status).toBe(204);
    await prisma.errand.update({ where: { id: errand.id }, data: { kind: "SHOPPER", status: "DELIVERED" } });
    expect((await see(customer, forCustomer)).status).toBe(204);
    expect((await see(agent, forAgent)).status).toBe(204);
  });
});

describe("the check comes first", () => {
  async function pair() {
    const customer = await createUser();
    const driver = await createDriver();
    const ride = await createRide(customer.userId, { status: "ACCEPTED", driverId: driver.driverId });
    return { driver, status: async () => (await see(customer, `job=RIDE&id=${ride.id}`)).status };
  }

  it("a waiting or refused photo is the person's alone, and they are told which", async () => {
    const { driver, status } = await pair();
    expect(await standing(driver)).toEqual({ state: "NONE" });
    await add(driver, 1);
    expect(await standing(driver)).toEqual({ state: "WAITING" });
    expect(await status()).toBe(204);
    expect(await decide(driver, false)).toBe(true);
    expect(await standing(driver)).toEqual({ state: "REFUSED", reason: expect.stringContaining("not clear") });
    expect(await status()).toBe(204);
    // A refusal is not turned round: a new photo is what changes it.
    expect(await decide(driver, true)).toBe(false);
  });

  it("an approval covers that photo only: a changed one waits again, and a removed one leaves nothing", async () => {
    const { driver, status } = await pair();
    await shown(driver, 1);
    expect(await standing(driver)).toEqual({ state: "SHOWN" });
    const approved = await keyOf(driver);
    await add(driver, 2);
    expect(await status()).toBe(204);
    expect(await standing(driver)).toEqual({ state: "WAITING" });
    // The admin still had the first one on the screen.
    expect(await decide(driver, true, { key: approved })).toBe(false);
    expect(await status()).toBe(204);
    await call(removeRoute, request("DELETE", "/api/users/photo", { user: driver }));
    expect(await prisma.user.findUniqueOrThrow({ where: { id: driver.userId } })).toMatchObject({ avatar: null, avatarForJobsAt: null });
    expect(await prisma.profilePhotoCheck.count({ where: { userId: driver.userId } })).toBe(0);
  });

  it("a photo already shown can be taken down", async () => {
    const { driver, status } = await pair();
    await shown(driver, 1);
    expect(await status()).toBe(200);
    expect(await decide(driver, false, { reason: "OFFENSIVE" })).toBe(true);
    expect(await status()).toBe(204);
  });

  it("a photo from an app that said only you see it stays private, and no admin can show it", async () => {
    const { driver, status } = await pair();
    await call(setRoute, request("PUT", "/api/users/photo", { user: driver, body: { image: jpeg(1).toString("base64") } }));
    expect(await standing(driver)).toEqual({ state: "PRIVATE" });
    expect(await decide(driver, true)).toBe(false);
    expect(await status()).toBe(204);
  });

  it("after a roll-back, a photo changed by the version before this one has no consent", async () => {
    const { driver, status } = await pair();
    await shown(driver, 1);
    // That version knows nothing of avatarForJobsAt and writes the key alone.
    await prisma.user.update({ where: { id: driver.userId }, data: { avatar: newProfilePhotoKey(driver.userId, "image/jpeg") } });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: driver.userId } })).avatarForJobsAt).toBeNull();
    expect(await standing(driver)).toEqual({ state: "PRIVATE" });
    expect(await decide(driver, true)).toBe(false);
    expect(await status()).toBe(204);
    // Added again by an app that says who will see it, it waits like any other.
    await add(driver, 2);
    expect(await standing(driver)).toEqual({ state: "WAITING" });
  });

  it("only an active admin decides, never on their own photo, and a refusal needs a reason", async () => {
    const { driver } = await pair();
    await add(driver, 1);
    const [other, gone] = [await createUser("MERCHANT"), await createUser("ADMIN")];
    await prisma.user.update({ where: { id: gone.userId }, data: { isActive: false } });
    for (const by of [other, gone, driver]) expect(await decide(driver, true, { by })).toBe(false);
    expect(await decide(driver, false, { reason: null })).toBe(false);
    expect(await prisma.profilePhotoCheck.count({ where: { userId: driver.userId } })).toBe(0);
  });

  it("an admin's own photo is not counted as work for them, but is for another admin", async () => {
    const [owner, second] = [await createUser("ADMIN"), await createUser("ADMIN")];
    const { driver } = await pair();
    await add(owner, 1);
    await add(driver, 2);
    const waitingFor = async (viewer: TestUser) => (await portal.user.findMany({ where: photosWaitingFor(viewer.userId), select: { id: true } })).map((u) => u.id);
    expect(await waitingFor(owner)).toContain(driver.userId);
    expect(await waitingFor(owner)).not.toContain(owner.userId);
    expect(await waitingFor(second)).toEqual(expect.arrayContaining([owner.userId, driver.userId]));
    expect(await portal.user.findFirst({ where: ownPhotoWaiting(owner.userId), select: { id: true } })).toEqual({ id: owner.userId });
    expect(await portal.user.count({ where: ownPhotoWaiting(second.userId) })).toBe(0);
    // The other admin settles it.
    expect(await decide(owner, true, { by: owner })).toBe(false);
    expect(await decide(owner, true, { by: second })).toBe(true);
    expect(await portal.user.count({ where: ownPhotoWaiting(owner.userId) })).toBe(0);
  });

  it("two admins at once: one decision stands", async () => {
    const { driver } = await pair();
    await add(driver, 1);
    const second = await createUser("ADMIN");
    const answers = await Promise.all([decide(driver, true), decide(driver, true, { by: second })]);
    expect(answers.filter(Boolean)).toHaveLength(1);
  });
});
