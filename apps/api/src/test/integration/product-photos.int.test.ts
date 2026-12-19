import { afterAll, beforeAll, describe, expect, it } from "@jest/globals";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { LocalDiskPhotoStore, newPhotoKey } from "@ride/db/photo-store";
import { GET as getStore } from "@/app/api/stores/[id]/route";
import { GET as getPhoto } from "@/app/api/product-photos/[id]/route";
import { setPhotoStoreForTests } from "@/lib/photo-store";
import { call, createProduct, createStore, createUser, data, prisma, request } from "./helpers";
import { throwawayDatabaseUrl } from "./guard";
import { createPrismaClient } from "@ride/db";

/**
 * Product photos reach customers only once an admin approves them (backlog R3, threat
 * model UP-4). The route handlers run as `ride_api`, against a real Postgres, and read the
 * bytes from a local photo store in a temporary folder.
 */

const root = mkdtempSync(path.join(tmpdir(), "ride-photos-it-"));
const store = new LocalDiskPhotoStore(root, { NODE_ENV: "test" });

beforeAll(() => setPhotoStoreForTests(store));
afterAll(async () => {
  setPhotoStoreForTests(undefined);
  rmSync(root, { recursive: true, force: true });
  await prisma.$disconnect();
});

type Status = "PENDING" | "APPROVED" | "REJECTED" | "REMOVED";

async function addPhoto(productId: string, status: Status, position = 0) {
  const uploader = await createUser("MERCHANT");
  const bytes = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from(`${status}-${position}-${Math.random()}`)]);
  const key = newPhotoKey(productId, "image/jpeg");
  await store.put(key, bytes);
  const photo = await prisma.productPhoto.create({
    data: {
      productId,
      storageKey: key,
      contentType: "image/jpeg",
      byteSize: bytes.length,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      position,
      status,
      uploadedById: uploader.userId,
    },
  });
  return { id: photo.id, bytes };
}

function photoRequest(id: string) {
  return getPhoto(new Request(`http://localhost/api/product-photos/${id}`), { params: Promise.resolve({ id }) });
}

interface ListedProduct {
  id: string;
  photos: { id: string }[];
}

async function listedProduct(storeId: string, productId: string): Promise<ListedProduct | undefined> {
  const res = await call(getStore, request("GET", `/api/stores/${storeId}`), { id: storeId });
  expect(res.status).toBe(200);
  const categories = data(res).categories as { products: ListedProduct[] }[];
  return categories.flatMap((c) => c.products).find((p) => p.id === productId);
}

describe("the store page lists a product's photos", () => {
  it("approved ones only, in the store's order; never pending, rejected or removed", async () => {
    const { storeId } = await createStore();
    const product = await createProduct(storeId);
    const second = await addPhoto(product.id, "APPROVED", 1);
    const first = await addPhoto(product.id, "APPROVED", 0);
    const pending = await addPhoto(product.id, "PENDING", 2);
    const rejected = await addPhoto(product.id, "REJECTED", 3);
    const removed = await addPhoto(product.id, "REMOVED", 4);

    const listed = await listedProduct(storeId, product.id);

    expect(listed?.photos).toEqual([{ id: first.id }, { id: second.id }]);
    const res = await call(getStore, request("GET", `/api/stores/${storeId}`), { id: storeId });
    for (const hidden of [pending, rejected, removed]) expect(res.text).not.toContain(hidden.id);
    // Nothing about where the bytes live, who uploaded them or how they were reviewed.
    for (const field of ["storageKey", "uploadedById", "reviewedById", "sha256", "status"]) {
      expect(res.text).not.toContain(`"${field}"`);
    }
  });

  it("an empty list for a product whose only photo is still waiting", async () => {
    const { storeId } = await createStore();
    const product = await createProduct(storeId);
    await addPhoto(product.id, "PENDING");

    expect((await listedProduct(storeId, product.id))?.photos).toEqual([]);
  });
});

describe("the photo route", () => {
  it("serves an approved photo's bytes, with its checked type and nosniff", async () => {
    const { storeId } = await createStore();
    const product = await createProduct(storeId);
    const photo = await addPhoto(product.id, "APPROVED");

    const res = await photoRequest(photo.id);

    expect(res.status).toBe(200);
    expect(Buffer.from(await res.arrayBuffer()).equals(photo.bytes)).toBe(true);
    expect(res.headers.get("content-type")).toBe("image/jpeg");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it.each<Status>(["PENDING", "REJECTED", "REMOVED"])("answers 404 for a %s photo, as for one that never existed", async (status) => {
    const { storeId } = await createStore();
    const product = await createProduct(storeId);
    const photo = await addPhoto(product.id, status);

    const res = await photoRequest(photo.id);

    expect(res.status).toBe(404);
    expect(Buffer.from(await res.arrayBuffer()).includes(photo.bytes)).toBe(false);
  });

  it("answers 404 for an approved photo of a store that is not approved, or a product off sale", async () => {
    const hiddenStore = await createStore({ approved: false });
    const onHiddenStore = await addPhoto((await createProduct(hiddenStore.storeId)).id, "APPROVED");
    const { storeId } = await createStore();
    const offSale = await addPhoto((await createProduct(storeId, { available: false })).id, "APPROVED");

    expect((await photoRequest(onHiddenStore.id)).status).toBe(404);
    expect((await photoRequest(offSale.id)).status).toBe(404);
  });

  it("answers 404 for an unknown or malformed id", async () => {
    expect((await photoRequest("no-such-photo")).status).toBe(404);
    expect((await photoRequest("../../etc/passwd")).status).toBe(404);
  });

  it("stops serving a photo as soon as it is removed", async () => {
    const { storeId } = await createStore();
    const product = await createProduct(storeId);
    const photo = await addPhoto(product.id, "APPROVED");
    expect((await photoRequest(photo.id)).status).toBe(200);

    await prisma.productPhoto.update({ where: { id: photo.id }, data: { status: "REMOVED", removedAt: new Date() } });

    expect((await photoRequest(photo.id)).status).toBe(404);
  });

  it("serves nothing when photos are off", async () => {
    const { storeId } = await createStore();
    const photo = await addPhoto((await createProduct(storeId)).id, "APPROVED");
    setPhotoStoreForTests(null);
    try {
      expect((await photoRequest(photo.id)).status).toBe(404);
    } finally {
      setPhotoStoreForTests(store);
    }
  });
});

describe("the database roles on ProductPhoto (ADR 0012)", () => {
  const owner = new URL(throwawayDatabaseUrl());
  const as = (role: string) => {
    const u = new URL(owner.toString());
    u.searchParams.set("options", `-c role=${role}`);
    return createPrismaClient({ connectionString: u.toString() });
  };
  const api = as("ride_api");
  const portal = as("ride_portal");
  afterAll(async () => {
    await api.$disconnect();
    await portal.$disconnect();
  });

  it("let the API read photos but never approve one", async () => {
    const { storeId } = await createStore();
    const photo = await addPhoto((await createProduct(storeId)).id, "PENDING");

    await expect(api.productPhoto.findUnique({ where: { id: photo.id } })).resolves.not.toBeNull();
    await expect(api.productPhoto.update({ where: { id: photo.id }, data: { status: "APPROVED" } })).rejects.toThrow(/denied/i);
  });

  it("let the portal approve a photo, and let neither delete one", async () => {
    const { storeId } = await createStore();
    const photo = await addPhoto((await createProduct(storeId)).id, "PENDING");

    const approved = await portal.productPhoto.updateMany({ where: { id: photo.id, status: "PENDING" }, data: { status: "APPROVED" } });
    expect(approved.count).toBe(1);
    await expect(portal.productPhoto.delete({ where: { id: photo.id } })).rejects.toThrow(/denied/i);
    await expect(api.productPhoto.delete({ where: { id: photo.id } })).rejects.toThrow(/denied/i);
  });
});
