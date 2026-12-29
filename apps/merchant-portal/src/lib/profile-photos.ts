import "server-only";
import type { Prisma } from "@ride/db";

/** A photo its owner put up for the people on their jobs, on an account that still works. */
const UP: Prisma.UserWhereInput = { avatar: { not: null }, avatarForJobsAt: { not: null }, isActive: true, deletedAt: null };

/** Waiting for an admin: a changed photo waits again, because a trigger drops the old check. */
export const PHOTO_WAITING: Prisma.UserWhereInput = { ...UP, photoCheck: null };
export const PHOTO_SHOWN: Prisma.UserWhereInput = { ...UP, photoCheck: { decision: "APPROVED" } };
