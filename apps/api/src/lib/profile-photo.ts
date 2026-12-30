import { recordAuditStrict } from "@ride/db";
import { newProfilePhotoKey } from "@ride/db/photo-store";
import { isProfilePhotoRefusal, PROFILE_PHOTO_REFUSALS, sanitizePhoto } from "@ride/db/photos";
import { z } from "zod";
import { auditRefusals } from "@/lib/actor";
import type { ActiveUser, UserRoleName } from "@/lib/auth";
import { mayContact } from "@/lib/blocks";
import { AppError, ConflictError, ValidationError } from "@/lib/errors";
import { otherPerson, type JobKind, type PersonOnJob } from "@/lib/job-people";
import { logger } from "@/lib/logger";
import { photoStore, removePhotoFile } from "@/lib/photo-store";
import type { Viewer } from "@/lib/policy";
import { prisma } from "@/lib/prisma";

/**
 * A person's profile photo (threat model PP-1 to PP-8).
 *
 * A face is personal information (POPIA). The person sees their own; the other side of a job sees
 * it while the job runs, once an admin has checked it (the owner's decision, 29 December 2026).
 * Nothing here takes a person's id: `readJobPhoto` takes a job, and the database says who is on it.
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
export const profilePhotoSchema = z.object({
  image: z.string().min(16).max(3_000_000),
  /**
   * The app told the person that the people on their jobs will see it. An app built before that
   * said "only you see this photo" and sends nothing, so its photos stay private.
   */
  forJobs: z.boolean().default(false),
});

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
async function swapKey(user: ActiveUser, previous: string | null, next: string | null, detail: { type?: string; bytes?: number; forJobs?: boolean }): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.user.updateMany({
      where: { id: user.userId, avatar: previous, isActive: true, deletedAt: null },
      // A trigger forgets the check of the photo that was there (migration 9w_photo_on_jobs).
      data: { avatar: next, avatarForJobsAt: detail.forJobs ? new Date() : null },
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
export async function setProfilePhoto(user: ActiveUser, base64: string, forJobs: boolean): Promise<{ avatar: string | null }> {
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
    taken = await swapKey(user, previous, key, { type: checked.type, bytes: checked.bytes.length, forJobs });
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

/** Who else sees the person's photo now, for their own profile. */
export type PhotoStanding = { state: "NONE" | "PRIVATE" | "WAITING" | "SHOWN" } | { state: "REFUSED"; reason: string };

export async function photoStanding(userId: string): Promise<PhotoStanding> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { avatar: true, avatarForJobsAt: true, photoCheck: { select: { photoKey: true, decision: true, reason: true } } },
  });
  if (!user?.avatar) return { state: "NONE" };
  if (!user.avatarForJobsAt) return { state: "PRIVATE" };
  const check = user.photoCheck?.photoKey === user.avatar ? user.photoCheck : null;
  if (!check) return { state: "WAITING" };
  if (check.decision === "APPROVED") return { state: "SHOWN" };
  return { state: "REFUSED", reason: isProfilePhotoRefusal(check.reason) ? PROFILE_PHOTO_REFUSALS[check.reason] : "choose another one." };
}

/** A shop and the pharmacy are businesses: nobody there has a face to show. */
const HAS_A_FACE: readonly string[] = ["CUSTOMER", "DRIVER", "RIDER", "AGENT"];

/**
 * The photo of the other person on one of the caller's jobs. Null for every reason alike (no
 * photo, not checked yet, refused, the job not running, a block between the two), so the answer
 * tells nobody which it was. A job the caller has no part in is a 404 and is audited.
 */
export async function readJobPhoto(viewer: Viewer, job: JobKind, id: string, who: PersonOnJob | undefined): Promise<Buffer | null> {
  const other = await auditRefusals(viewer, { action: "profile.photo.read", entityType: "User", entityId: null, detail: { job, id } }, () =>
    otherPerson(viewer, job, id, who)
  );
  if (!other.running || !HAS_A_FACE.includes(other.about)) return null;
  if (!(await mayContact(viewer.userId, other.userId))) return null;

  const person = await prisma.user.findFirst({
    where: { id: other.userId, isActive: true, deletedAt: null, avatarForJobsAt: { not: null }, photoCheck: { decision: "APPROVED" } },
    select: { avatar: true, photoCheck: { select: { photoKey: true } } },
  });
  // The approval counts for the photo it was given to and no other.
  if (!person?.avatar || person.photoCheck?.photoKey !== person.avatar) return null;
  return (await photoStore()?.get(person.avatar)) ?? null;
}
