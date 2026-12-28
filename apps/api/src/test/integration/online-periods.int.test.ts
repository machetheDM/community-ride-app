import { afterAll, describe, expect, it } from "@jest/globals";
import { PATCH as patchDriver } from "@/app/api/drivers/me/route";
import { PATCH as patchRider } from "@/app/api/riders/me/route";
import { GET as availableRides } from "@/app/api/rides/available/route";
import { GET as availableDeliveries } from "@/app/api/deliveries/available/route";
import { call, createDriver, createRider, createUser, prisma, request, type TestUser } from "./helpers";

/**
 * When drivers and riders are online (migration 9u_online_periods, threat model OC-12), through
 * the routes, which run as `ride_api`.
 */

afterAll(async () => {
  await prisma.$disconnect();
});

const MINUTE = 60_000;
const periods = (user: TestUser) => prisma.onlinePeriod.findMany({ where: { userId: user.userId }, orderBy: { startedAt: "asc" } });
const drive = (user: TestUser, body: unknown) => call(patchDriver, request("PATCH", "/api/drivers/me", { user, body }));
const askForRides = (user: TestUser) => call(availableRides, request("GET", "/api/rides/available", { user }));

/** Moves a person's open period into the past, as if the app had last been heard from then. */
async function lastHeard(user: TestUser, minutesAgo: number) {
  const at = new Date(Date.now() - minutesAgo * MINUTE);
  await prisma.onlinePeriod.updateMany({
    where: { userId: user.userId, endedAt: null },
    data: { startedAt: new Date(at.getTime() - 60 * MINUTE), lastSeenAt: at },
  });
  return at;
}

describe("a driver's online times", () => {
  it("start when they go online and end when they go offline, in UTC", async () => {
    const driver = await createDriver({ online: false });
    const before = Date.now();
    expect((await drive(driver, { isOnline: true })).status).toBe(200);
    expect((await drive(driver, { isOnline: true })).status).toBe(200);

    const [open, ...more] = await periods(driver);
    expect(more).toEqual([]);
    expect(open).toMatchObject({ kind: "DRIVER", endedAt: null });
    // A session in South African time would put this two hours out.
    expect(Math.abs(open.startedAt.getTime() - before)).toBeLessThan(MINUTE);

    expect((await drive(driver, { isOnline: false })).status).toBe(200);
    const closed = await periods(driver);
    expect(closed).toHaveLength(1);
    expect(closed[0].endedAt!.getTime()).toBeGreaterThanOrEqual(open.startedAt.getTime());
  });

  it("carry on while the app asks for rides", async () => {
    const driver = await createDriver({ online: false });
    await drive(driver, { isOnline: true });
    const at = await lastHeard(driver, 5);

    expect((await askForRides(driver)).status).toBe(200);

    const rows = await periods(driver);
    expect(rows).toHaveLength(1);
    expect(rows[0].lastSeenAt.getTime()).toBeGreaterThan(at.getTime() + 4 * MINUTE);
  });

  it("stop when the app went quiet, although the switch stayed on", async () => {
    const driver = await createDriver({ online: false });
    await drive(driver, { isOnline: true });
    const at = await lastHeard(driver, 8 * 60);

    // Going offline the next morning does not make the night count.
    await drive(driver, { isOnline: false });

    const rows = await periods(driver);
    expect(rows).toHaveLength(1);
    expect(rows[0].endedAt).toEqual(at);
  });

  it("start again when the app comes back after going quiet", async () => {
    const driver = await createDriver({ online: false });
    await drive(driver, { isOnline: true });
    const at = await lastHeard(driver, 40);

    await askForRides(driver);

    const rows = await periods(driver);
    expect(rows.map((r) => r.endedAt)).toEqual([at, null]);
  });

  it("hold one open period however many requests arrive at once", async () => {
    const driver = await createDriver({ online: true });
    await Promise.all(Array.from({ length: 8 }, () => askForRides(driver)));
    expect(await periods(driver)).toHaveLength(1);
  });

  it("never open for someone whose switch is off", async () => {
    const driver = await createDriver({ online: false });
    await askForRides(driver);
    await prisma.$executeRaw`SELECT ride.note_online(${driver.userId})`;
    expect(await periods(driver)).toEqual([]);
  });
});

describe("who else is recorded", () => {
  it("a scooter rider, as a rider, even before their location is known", async () => {
    const rider = await createRider({ online: false });
    await call(patchRider, request("PATCH", "/api/riders/me", { user: rider, body: { isOnline: true } }));
    const at = await lastHeard(rider, 5);
    await call(availableDeliveries, request("GET", "/api/deliveries/available", { user: rider }));

    const rows = await periods(rider);
    expect(rows).toHaveLength(1);
    expect(rows[0].kind).toBe("RIDER");
    expect(rows[0].lastSeenAt.getTime()).toBeGreaterThan(at.getTime());
  });

  it("never a customer", async () => {
    const customer = await createUser();
    await prisma.$executeRaw`SELECT ride.note_online(${customer.userId})`;
    expect(await periods(customer)).toEqual([]);
  });

  it("nobody who has deleted their account", async () => {
    const driver = await createDriver({ online: false });
    await drive(driver, { isOnline: true });
    expect(await periods(driver)).toHaveLength(1);

    const [{ result }] = await prisma.$queryRaw<{ result: { deleted: boolean } }[]>`SELECT ride.delete_account(${driver.userId}) AS result`;

    expect(result.deleted).toBe(true);
    expect(await periods(driver)).toEqual([]);
  });
});
