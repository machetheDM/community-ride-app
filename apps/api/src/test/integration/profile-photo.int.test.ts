import { afterAll, beforeAll, beforeEach, describe, expect, it } from "@jest/globals";
import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { deleteAccount } from "@ride/db/account-deletion";
import { LocalDiskPhotoStore, newErrandPhotoKey, newProfilePhotoKey, type PhotoStore } from "@ride/db/photo-store";
import { DELETE as removeRoute, GET as readRoute, PUT as setRoute } from "@/app/api/users/photo/route";
import { GET as getRide } from "@/app/api/rides/[id]/route";
import { setPhotoStoreForTests } from "@/lib/photo-store";
import { photoVersion } from "@/lib/profile-photo";
import { PROFILE_PHOTOS_PER_DAY } from "@/lib/shared-limit";
import { auditRows, call, createDriver, createRide, createRider, createUser, data, prisma, request, type TestUser } from "./helpers";

/**
 * A person's own profile photo (threat model PP-1 to PP-6), through the routes as `ride_api`.
 * The picture is a drawn grey square with a planted GPS note, never a person.
 */

const root = mkdtempSync(path.join(tmpdir(), "ride-profile-photo-it-"));
const store = new LocalDiskPhotoStore(root, { NODE_ENV: "test" });
const PLACE = "GPS-26.2041,28.0473";

/** The smallest file the metadata stripper accepts as a JPEG, with an EXIF segment naming a place. */
function jpeg(mark = 0): Buffer {
  const segment = (marker: number, body: Buffer) => {
    const head = Buffer.from([0xff, marker, 0, 0]);
    head.writeUInt16BE(body.length + 2, 2);
    return Buffer.concat([head, body]);
  };
  return Buffer.concat([
    Buffer.from([0xff, 0xd8]),
    segment(0xe1, Buffer.from(`Exif\0\0${PLACE}`, "latin1")),
    segment(0xdb, Buffer.alloc(65, 1)),
    segment(0xc0, Buffer.from([8, 0, 1, 0, 1, 1, 1, 0x11, 0])),
    segment(0xda, Buffer.from([1, 1, 0, 0, 63, 0])),
    Buffer.from([mark, 0x12, 0x34, 0xff, 0xd9]),
  ]);
}

const put = (user: TestUser | undefined, image: Buffer) =>
  call(setRoute, request("PUT", "/api/users/photo", { user, body: { image: image.toString("base64") } }));
const remove = (user: TestUser) => call(removeRoute, request("DELETE", "/api/users/photo", { user }));
const read = (user?: TestUser) => readRoute(request("GET", "/api/users/photo", { user }), { params: Promise.resolve({}) });
const keyOf = async (user: TestUser) => (await prisma.user.findUniqueOrThrow({ where: { id: user.userId } })).avatar;
const filesOf = (user: TestUser) => {
  try {
    return readdirSync(path.join(root, "people", user.userId));
  } catch {
    return [];
  }
};

beforeAll(() => setPhotoStoreForTests(store));
beforeEach(async () => {
  setPhotoStoreForTests(store);
  await prisma.rateCounter.deleteMany({});
});
afterAll(async () => {
  setPhotoStoreForTests(undefined);
  rmSync(root, { recursive: true, force: true });
  await prisma.$disconnect();
});

describe("a person's own profile photo", () => {
  it.each(["CUSTOMER", "DRIVER", "RIDER", "ERRAND_AGENT"] as const)("is set, seen, changed and removed by a %s", async (role) => {
    const user = role === "DRIVER" ? await createDriver() : role === "RIDER" ? await createRider() : await createUser(role);
    expect((await read(user)).status).toBe(404);

    const first = await put(user, jpeg(1));
    expect(first.status).toBe(200);
    const firstVersion = data(first).avatar;
    const seen = await read(user);
    expect(seen.status).toBe(200);
    expect(seen.headers.get("content-type")).toBe("image/jpeg");
    expect(seen.headers.get("cache-control")).toBe("private, no-store");

    const second = await put(user, jpeg(2));
    expect(data(second).avatar).not.toBe(firstVersion);
    expect(filesOf(user)).toHaveLength(1);

    expect(await remove(user)).toMatchObject({ status: 200, body: { data: { avatar: null } } });
    expect(filesOf(user)).toEqual([]);
    expect(await keyOf(user)).toBeNull();
    expect((await read(user)).status).toBe(404);
    // Removing it again is not an error.
    expect((await remove(user)).status).toBe(200);
    expect((await auditRows(user.userId)).map((a) => a.action).sort()).toEqual(["profile.photo.removed", "profile.photo.set", "profile.photo.set"]);
  });

  it("loses the place a phone writes into it", async () => {
    const user = await createUser();
    expect(jpeg().toString("latin1")).toContain(PLACE);
    await put(user, jpeg());
    const stored = await store.get((await keyOf(user))!);
    expect(stored!.toString("latin1")).not.toContain(PLACE);
    expect(stored!.toString("latin1")).not.toContain("Exif");
  });

  it("is never another person's: each session reads its own", async () => {
    const [one, two] = [await createUser(), await createUser()];
    await put(one, jpeg(1));
    expect((await read(two)).status).toBe(404);
    await put(two, jpeg(2));
    const bytes = async (u: TestUser) => Buffer.from(await (await read(u)).arrayBuffer());
    expect((await bytes(one)).equals(await bytes(two))).toBe(false);
  });

  it("is refused without a session, and to a suspended account", async () => {
    expect((await read()).status).toBe(401);
    expect((await put(undefined, jpeg())).status).toBe(401);
    const suspended = await createUser();
    await put(suspended, jpeg());
    await prisma.user.update({ where: { id: suspended.userId }, data: { isActive: false } });
    expect((await read(suspended)).status).toBe(401);
  });

  it("is for a shop owner and an admin too, who use the apps like anybody else", async () => {
    for (const role of ["MERCHANT", "ADMIN"] as const) {
      const person = await createUser(role);
      expect((await put(person, jpeg())).status).toBe(200);
      expect((await read(person)).status).toBe(200);
    }
  });

  it("is not shown to the other side of a job, and no key leaves the API", async () => {
    const customer = await createUser();
    const driver = await createDriver();
    for (const person of [customer, driver]) await put(person, jpeg());
    const ride = await createRide(customer.userId, { status: "ACCEPTED", driverId: driver.driverId });
    for (const viewer of [customer, driver]) {
      const res = await call(getRide, request("GET", `/api/rides/${ride.id}`, { user: viewer }), { id: ride.id });
      expect(res.status).toBe(200);
      expect(res.text).not.toContain("avatar");
      expect(res.text).not.toContain("people/");
    }
  });

  it("refuses what is not a picture and keeps the photo that was there", async () => {
    const user = await createUser();
    await put(user, jpeg());
    const before = await keyOf(user);
    expect((await put(user, Buffer.from("<html><script>alert(1)</script></html>"))).status).toBe(400);
    expect(await keyOf(user)).toBe(before);
    expect(filesOf(user)).toHaveLength(1);
  });

  it("takes ten new photos a day and no more", async () => {
    const user = await createUser();
    for (let i = 0; i < PROFILE_PHOTOS_PER_DAY; i++) expect((await put(user, jpeg(i))).status).toBe(200);
    expect((await put(user, jpeg(99))).status).toBe(429);
    expect((await remove(user)).status).toBe(200);
  });
});

describe("the file never outlives the photo", () => {
  it("when two phones change it at once: one file is left, the one the account points at", async () => {
    const user = await createUser();
    await put(user, jpeg());
    const answers = await Promise.all([1, 2, 3, 4].map((n) => put(user, jpeg(n))));
    expect(answers.every((a) => a.status === 200 || a.status === 409)).toBe(true);
    expect(filesOf(user)).toEqual([path.basename((await keyOf(user))!)]);
  });

  it("when the account is deleted while a photo is on its way", async () => {
    const user = await createUser();
    const slow: PhotoStore = {
      kind: "local",
      get: (key) => store.get(key),
      remove: (key) => store.remove(key),
      put: async (key, bytes) => {
        await store.put(key, bytes);
        await deleteAccount(prisma, { id: user.userId, role: "CUSTOMER" }, { channel: "app" });
      },
    };
    setPhotoStoreForTests(slow);
    expect((await put(user, jpeg())).status).toBe(409);
    expect(await keyOf(user)).toBeNull();
    expect(filesOf(user)).toEqual([]);
  });

  it("or its key is in the audit log, when the store refuses to delete it", async () => {
    const user = await createUser();
    await put(user, jpeg());
    const key = await keyOf(user);
    setPhotoStoreForTests({ kind: "local", get: (k) => store.get(k), put: (k, b) => store.put(k, b), remove: async () => { throw new Error("down"); } });
    expect((await remove(user)).status).toBe(200);
    expect((await auditRows(user.userId)).find((a) => a.action === "profile.photo.photo_left")?.detail).toEqual({ key });
  });

  it("and a store that is down saves nothing and says so", async () => {
    const user = await createUser();
    setPhotoStoreForTests({ kind: "local", get: async () => null, remove: async () => undefined, put: async () => { throw new Error("403"); } });
    expect(await put(user, jpeg())).toMatchObject({ status: 503, body: { code: "PHOTO_NOT_STORED" } });
    expect(await keyOf(user)).toBeNull();
  });
});

describe("the database's own rule (migration 9t)", () => {
  it("keeps the key in the person's own folder: never a prescription, never another person's", async () => {
    const [user, other] = [await createUser(), await createUser()];
    for (const avatar of [newErrandPhotoKey("some-errand", "image/jpeg"), newProfilePhotoKey(other.userId, "image/jpeg"), "https://example.test/x.jpg"]) {
      await expect(prisma.user.update({ where: { id: user.userId }, data: { avatar } })).rejects.toThrow(/User_avatar_own_key_check/);
    }
    const own = newProfilePhotoKey(user.userId, "image/webp");
    await prisma.user.update({ where: { id: user.userId }, data: { avatar: own } });
    expect(photoVersion(own)).toMatch(/^[a-f0-9]{32}$/);
  });
});
