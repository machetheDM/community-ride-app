import { recordAuditStrict } from "@ride/db";
import { newProfilePhotoKey } from "@ride/db/photo-store";
import { sanitizePhoto } from "@ride/db/photos";
import { z } from "zod";
import type { ActiveUser, UserRoleName } from "@/lib/auth";
import { AppError, ConflictError, ValidationError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import { photoStore, removePhotoFile } from "@/lib/photo-store";
import { prisma } from "@/lib/prisma";

/**
 * A person's own profile photo (threat model PP-1 to PP-6).
 *
 * A face is personal information (POPIA), so for now only the person sees it: every function here
 * takes the signed-in account and none takes somebody else's id. Showing it to the other side of a
 * job, and who checks it first, is the owner's decision and not built.
 *
 * The bytes are in the private photo store; `User.avatar` holds their key. The file goes when the
 * photo is replaced or removed and when the account is deleted (`ride.delete_account`).
 */

/**
 * Who uses the apps, and so has a profile to put a photo on. A shop owner and an admin order and
 * ride like anybody else: leaving them out refused the owner's own photo (29 December 2026).
 */
export const PROFILE_PHOTO_ROLES: UserRoleName[] = ["CUSTOMER", "DRIVER", "RIDER", "ERRAND_AGENT", "MERCHANT", "ADMIN"];

/** Base64, as till slips are sent. The real limit is on the bytes: 2 MB, in `sanitizePhoto`. */
export const profilePhotoSchema = z.object({ image: z.string().min(16).max(3_000_000) });

/**
 * What the apps get in place of the key: the random part of its name. It is different for every
 * photo, so a phone knows when to fetch again, and it opens nothing.
 */
export function photoVersion(key: string | null): string | null {
  return key?.match(/^people\/.+\/([a-f0-9]{32})\.[a-z]+$/)?.[1] ?? null;
}

async function currentKey(userId: string): Promise<string | null> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { avatar: true } });
  return user?.avatar ?? null;
}

/**
 * Points the account at `next`, only if it still has `previous` and still exists: of two phones
 * changing it at once one is refused, and an account deleted meanwhile gets no new photo.
 */
async function swapKey(user: ActiveUser, previous: string | null, next: string | null, detail: { type?: string; bytes?: number }): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.user.updateMany({
      where: { id: user.userId, avatar: previous, isActive: true, deletedAt: null },
      data: { avatar: next },
    });
    if (count !== 1) return false;
    await recordAuditStrict(tx, {
      actorUserId: user.userId,
      actorRole: user.role,
      action: next ? "profile.photo.set" : "profile.photo.removed",
      entityType: "User",
      entityId: user.userId,
      detail: { ...detail, replaced: next !== null && previous !== null },
    });
    return true;
  });
}

const CHANGED_ELSEWHERE = "Your photo was changed on another phone. Look at it there, then try again.";

/** Checks, cleans and stores a new photo, then deletes the one it replaces. */
export async function setProfilePhoto(user: ActiveUser, base64: string): Promise<{ avatar: string | null }> {
  const store = photoStore();
  if (!store) throw new AppError("Photos are not switched on here", 503, "PHOTOS_OFF");
  const checked = sanitizePhoto(Buffer.from(base64.replace(/^data:[^,]*,/, ""), "base64"));
  if (!checked.ok) throw new ValidationError(checked.reason);

  const previous = await currentKey(user.userId);
  const key = newProfilePhotoKey(user.userId, checked.type);
  try {
    await store.put(key, checked.bytes, checked.type);
  } catch (error) {
    logger.error(`Profile photo not stored: ${error instanceof Error ? error.message : "unknown"}`);
    throw new AppError("We could not save your photo. Try again later.", 503, "PHOTO_NOT_STORED");
  }

  // The file is written first, so whatever stops the account from taking it must also delete it.
  let taken = false;
  try {
    taken = await swapKey(user, previous, key, { type: checked.type, bytes: checked.bytes.length });
  } finally {
    if (!taken) await removePhotoFile(key, user.userId, "profile.photo");
  }
  if (!taken) throw new ConflictError(CHANGED_ELSEWHERE);
  if (previous) await removePhotoFile(previous, user.userId, "profile.photo");
  return { avatar: photoVersion(key) };
}

/** Removes the photo and its file. Having none already is not an error. */
export async function removeProfilePhoto(user: ActiveUser): Promise<{ avatar: null }> {
  const previous = await currentKey(user.userId);
  if (previous) {
    if (!(await swapKey(user, previous, null, {}))) throw new ConflictError(CHANGED_ELSEWHERE);
    await removePhotoFile(previous, user.userId, "profile.photo");
  }
  return { avatar: null };
}

/** The person's own photo, or null when there is none. */
export async function readProfilePhoto(userId: string): Promise<Buffer | null> {
  const key = await currentKey(userId);
  const store = photoStore();
  return key && store ? store.get(key) : null;
}
