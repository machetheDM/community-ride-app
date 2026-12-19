"use server";

import { revalidatePath } from "next/cache";
import { recordAuditStrict, type Prisma } from "@ride/db";
import {
  isPhotoRejectReason,
  movedOrder,
  photoLimitRefusal,
  sanitizePhoto,
  PHOTO_MAX_BYTES,
} from "@ride/db/photos";
import { newPhotoKey } from "@ride/db/photo-store";
import { prisma } from "./prisma";
import { sessionFor, type PortalSession } from "./session";
import { requestIp } from "./audit";
import { photoStore } from "./photo-store";
import type { FormState } from "./event-actions";

/**
 * Product photos (backlog R3; threat model UP-1 to UP-5). A store uploads, orders and
 * removes the photos of its own products; an admin approves or rejects each new one before
 * any customer sees it.
 *
 * Server Actions are public endpoints: each one checks the session itself and, for a store,
 * that the product belongs to the merchant loaded from the database on this request. Every
 * state change is a conditional write on the state it expects, and every change to which
 * photos exist runs under the product's advisory lock, so two uploads at once cannot both
 * take the fifth place.
 */

const ACTIVE = ["PENDING", "APPROVED"] as const;

function id(value: FormDataEntryValue | null): string | null {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(value) ? value : null;
}

async function lockProduct(tx: Prisma.TransactionClient, productId: string): Promise<void> {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`product-photos:${productId}`}, 0))`;
}

/** The product, only if this merchant's store sells it. */
async function ownedProduct(session: PortalSession, productId: string) {
  if (!session.merchantId) return null;
  return prisma.product.findFirst({
    where: { id: productId, store: { merchantId: session.merchantId } },
    select: { id: true, storeId: true },
  });
}

/** The photo, only if it is one of this merchant's and still shown or waiting. */
async function ownedPhoto(session: PortalSession, photoId: string) {
  if (!session.merchantId) return null;
  return prisma.productPhoto.findFirst({
    where: { id: photoId, status: { in: [...ACTIVE] }, product: { store: { merchantId: session.merchantId } } },
    select: { id: true, productId: true, storageKey: true, status: true },
  });
}

/** Best effort: a stray object costs storage, never exposure, since nothing serves it. */
async function deleteBytes(key: string): Promise<void> {
  try {
    await photoStore()?.remove(key);
  } catch (error) {
    console.error("photo bytes not deleted", { key, error: error instanceof Error ? error.message : String(error) });
  }
}

export async function uploadProductPhoto(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await sessionFor("merchant");
  if (!session) return { error: "Not authenticated" };
  const productId = id(formData.get("productId"));
  if (!productId) return { error: "Product not found" };
  const product = await ownedProduct(session, productId);
  if (!product) return { error: "Product not found" };

  const store = photoStore();
  if (!store) return { error: "Photo uploads are not switched on yet" };

  const file = formData.get("photo");
  if (!(file instanceof File) || file.size === 0) return { errors: { photo: "Choose a photo" } };
  // Refused before the bytes are read: the action's body limit is 3 MB, the photo's 2 MB.
  if (file.size > PHOTO_MAX_BYTES) return { errors: { photo: "Each photo must be 2 MB or smaller" } };
  const checked = sanitizePhoto(Buffer.from(await file.arrayBuffer()));
  if (!checked.ok) return { errors: { photo: checked.reason } };

  const already = await prisma.productPhoto.count({ where: { productId, status: { in: [...ACTIVE] } } });
  const early = photoLimitRefusal(already);
  if (early) return { errors: { photo: early } };

  const key = newPhotoKey(productId, checked.type);
  await store.put(key, checked.bytes, checked.type);

  const ip = await requestIp();
  try {
    const photoId = await prisma.$transaction(async (tx) => {
      await lockProduct(tx, productId);
      const active = await tx.productPhoto.findMany({
        where: { productId, status: { in: [...ACTIVE] } },
        select: { position: true },
        orderBy: { position: "desc" },
      });
      const refusal = photoLimitRefusal(active.length);
      if (refusal) throw new LimitReached(refusal);
      const photo = await tx.productPhoto.create({
        data: {
          productId,
          storageKey: key,
          contentType: checked.type,
          byteSize: checked.bytes.length,
          sha256: checked.sha256,
          position: (active[0]?.position ?? -1) + 1,
          uploadedById: session.userId,
        },
        select: { id: true },
      });
      await recordAuditStrict(tx, {
        actorUserId: session.userId,
        actorRole: session.role,
        action: "product_photo.upload",
        entityType: "ProductPhoto",
        entityId: photo.id,
        ip,
        detail: {
          channel: "portal",
          productId,
          type: checked.type,
          bytes: checked.bytes.length,
          sha256: checked.sha256,
          metadataRemoved: checked.removed.join(","),
        },
      });
      return photo.id;
    });
    revalidatePath("/dashboard/products");
    return { ok: true, id: photoId };
  } catch (error) {
    await deleteBytes(key);
    if (error instanceof LimitReached) return { errors: { photo: error.message } };
    throw error;
  }
}

class LimitReached extends Error {}

/** Moves a photo one place earlier or later; the first is the one on the menu. */
export async function moveProductPhoto(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await sessionFor("merchant");
  if (!session) return { error: "Not authenticated" };
  const photoId = id(formData.get("photoId"));
  const direction = formData.get("direction");
  if (!photoId || (direction !== "up" && direction !== "down")) return { error: "Photo not found" };
  const photo = await ownedPhoto(session, photoId);
  if (!photo) return { error: "Photo not found" };

  const moved = await prisma.$transaction(async (tx) => {
    await lockProduct(tx, photo.productId);
    const photos = await tx.productPhoto.findMany({
      where: { productId: photo.productId, status: { in: [...ACTIVE] } },
      select: { id: true },
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
    });
    const order = movedOrder(
      photos.map((p) => p.id),
      photoId,
      direction,
    );
    if (!order) return false;
    for (const [position, each] of order.entries()) {
      await tx.productPhoto.updateMany({ where: { id: each, status: { in: [...ACTIVE] } }, data: { position } });
    }
    return true;
  });
  if (!moved) return { error: direction === "up" ? "This photo is already first" : "This photo is already last" };
  revalidatePath("/dashboard/products");
  return { ok: true };
}

/** Takes a photo off the product and deletes its bytes; the row stays, marked REMOVED. */
export async function removeProductPhoto(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await sessionFor("merchant");
  if (!session) return { error: "Not authenticated" };
  const photoId = id(formData.get("photoId"));
  if (!photoId) return { error: "Photo not found" };
  const photo = await ownedPhoto(session, photoId);
  if (!photo) return { error: "Photo not found" };

  const ip = await requestIp();
  const done = await prisma.$transaction(async (tx) => {
    await lockProduct(tx, photo.productId);
    const written = await tx.productPhoto.updateMany({
      where: { id: photoId, status: { in: [...ACTIVE] } },
      data: { status: "REMOVED", removedAt: new Date() },
    });
    if (written.count !== 1) return false;
    await recordAuditStrict(tx, {
      actorUserId: session.userId,
      actorRole: session.role,
      action: "product_photo.remove",
      entityType: "ProductPhoto",
      entityId: photoId,
      ip,
      detail: { channel: "portal", productId: photo.productId, was: photo.status },
    });
    return true;
  });
  if (!done) return { error: "This photo has already been removed" };
  await deleteBytes(photo.storageKey);
  revalidatePath("/dashboard/products");
  return { ok: true };
}

async function loadPending(photoId: string) {
  return prisma.productPhoto.findUnique({
    where: { id: photoId },
    select: { id: true, status: true, productId: true, storageKey: true, uploadedById: true },
  });
}

/** An admin shows a pending photo to customers. Nobody approves their own upload. */
export async function approveProductPhoto(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await sessionFor("admin");
  if (!session) return { error: "Not authenticated" };
  const photoId = id(formData.get("photoId"));
  if (!photoId) return { error: "Photo not found" };
  const photo = await loadPending(photoId);
  if (!photo || photo.status !== "PENDING") return { error: "This photo is no longer waiting" };
  if (photo.uploadedById === session.userId) return { error: "Another admin must review a photo you uploaded" };

  const ip = await requestIp();
  const done = await prisma.$transaction(async (tx) => {
    const written = await tx.productPhoto.updateMany({
      where: { id: photoId, status: "PENDING" },
      data: { status: "APPROVED", reviewedById: session.userId, reviewedAt: new Date() },
    });
    if (written.count !== 1) return false;
    await recordAuditStrict(tx, {
      actorUserId: session.userId,
      actorRole: session.role,
      action: "product_photo.approve",
      entityType: "ProductPhoto",
      entityId: photoId,
      ip,
      detail: { channel: "portal", productId: photo.productId },
    });
    return true;
  });
  if (!done) return { error: "Someone has already reviewed this photo" };
  revalidatePath("/dashboard/photos");
  revalidatePath("/dashboard/products");
  return { ok: true, id: photoId };
}

/** An admin turns a pending photo down, with a reason from a fixed list; its bytes are deleted. */
export async function rejectProductPhoto(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await sessionFor("admin");
  if (!session) return { error: "Not authenticated" };
  const photoId = id(formData.get("photoId"));
  if (!photoId) return { error: "Photo not found" };
  const reason = formData.get("reason");
  if (!isPhotoRejectReason(reason)) return { errors: { reason: "Choose a reason" } };
  const photo = await loadPending(photoId);
  if (!photo || photo.status !== "PENDING") return { error: "This photo is no longer waiting" };
  if (photo.uploadedById === session.userId) return { error: "Another admin must review a photo you uploaded" };

  const ip = await requestIp();
  const done = await prisma.$transaction(async (tx) => {
    const written = await tx.productPhoto.updateMany({
      where: { id: photoId, status: "PENDING" },
      data: { status: "REJECTED", reviewedById: session.userId, reviewedAt: new Date(), rejectReason: reason },
    });
    if (written.count !== 1) return false;
    await recordAuditStrict(tx, {
      actorUserId: session.userId,
      actorRole: session.role,
      action: "product_photo.reject",
      entityType: "ProductPhoto",
      entityId: photoId,
      ip,
      detail: { channel: "portal", productId: photo.productId, reason },
    });
    return true;
  });
  if (!done) return { error: "Someone has already reviewed this photo" };
  // A rejected photo may show a person (POPIA): its bytes do not stay.
  await deleteBytes(photo.storageKey);
  revalidatePath("/dashboard/photos");
  revalidatePath("/dashboard/products");
  return { ok: true, id: photoId };
}
