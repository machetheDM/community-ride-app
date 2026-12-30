import "server-only";
import type { Prisma } from "@ride/db";

/** A photo its owner put up for the people on their jobs, on an account that still works. */
const UP: Prisma.UserWhereInput = { avatar: { not: null }, avatarForJobsAt: { not: null }, isActive: true, deletedAt: null };

/** Waiting for an admin: a changed photo waits again, because a trigger drops the old check. */
const WAITING: Prisma.UserWhereInput = { ...UP, photoCheck: null };

/**
 * Waiting for this admin. Their own is not theirs to decide (`ride.check_profile_photo`), so it
 * is never counted as work for them: with one admin it would stay in the count for good.
 */
export const photosWaitingFor = (adminId: string): Prisma.UserWhereInput => ({ ...WAITING, id: { not: adminId } });
/** The admin's own photo while it waits for another admin. */
export const ownPhotoWaiting = (adminId: string): Prisma.UserWhereInput => ({ ...WAITING, id: adminId });
export const PHOTO_SHOWN: Prisma.UserWhereInput = { ...UP, photoCheck: { decision: "APPROVED" } };
