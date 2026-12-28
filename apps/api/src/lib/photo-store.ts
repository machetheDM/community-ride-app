import { recordAudit } from "@ride/db";
import { photoStoreFromEnv, type PhotoStore } from "@ride/db/photo-store";
import { logger } from "@/lib/logger";
import { prisma } from "@/lib/prisma";

/**
 * The API's photo store, made once per instance from the environment
 * (`@ride/db/photo-store`). Null when photos are off: then no photo is served.
 * Tests swap it with `setPhotoStoreForTests`.
 */
let store: PhotoStore | null | undefined;

export function photoStore(): PhotoStore | null {
  if (store === undefined) store = photoStoreFromEnv();
  return store;
}

export function setPhotoStoreForTests(next: PhotoStore | null | undefined): void {
  store = next;
}

/**
 * Deletes a file that nothing in the database points at any more. Never throws: what the person
 * asked for is already done. A file that could not be removed leaves its key in the audit log as
 * `<action>.photo_left`, or nothing would know it still exists.
 */
export async function removePhotoFile(key: string, userId: string, action: string): Promise<void> {
  try {
    const from = photoStore();
    if (!from) throw new Error("no photo store");
    await from.remove(key);
  } catch (error) {
    logger.error(`${action} left a photo behind: ${error instanceof Error ? error.message : "unknown"}`);
    await recordAudit(prisma, { actorUserId: userId, action: `${action}.photo_left`, entityType: "User", entityId: userId, detail: { key } });
  }
}
