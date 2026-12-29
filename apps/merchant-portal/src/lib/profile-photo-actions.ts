"use server";

import { revalidatePath } from "next/cache";
import { recordAuditStrict } from "@ride/db";
import { isPhotoKey } from "@ride/db/photo-store";
import { isProfilePhotoRefusal } from "@ride/db/photos";
import { prisma } from "./prisma";
import { sessionFor } from "./session";
import { requestIp } from "./audit";
import type { FormState } from "./event-actions";

/**
 * An admin's check of a person's own photo (threat model PP-6, PP-7). The database holds the
 * rules (`ride.check_profile_photo`): the portal cannot write a decision itself, and the photo
 * decided on is the one that was on the screen, so one changed meanwhile waits again.
 */
async function decide(formData: FormData, reason: string | null): Promise<FormState> {
  const session = await sessionFor("admin");
  if (!session) return { error: "Not authenticated" };
  const key = formData.get("photoId");
  if (typeof key !== "string" || !key.startsWith("people/") || !isPhotoKey(key)) return { error: "Photo not found" };
  const userId = key.split("/")[1];
  if (userId === session.userId) return { error: "Another admin must check your own photo" };

  const ip = await requestIp();
  const done = await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ done: boolean }[]>`
      SELECT ride.check_profile_photo(${session.userId}, ${userId}, ${key}, ${reason === null}, ${reason}) AS done`;
    if (!rows[0]?.done) return false;
    await recordAuditStrict(tx, {
      actorUserId: session.userId,
      actorRole: session.role,
      action: reason === null ? "profile_photo.approve" : "profile_photo.reject",
      entityType: "User",
      entityId: userId,
      ip,
      detail: { channel: "portal", ...(reason === null ? {} : { reason }) },
    });
    return true;
  });
  revalidatePath("/dashboard/profile-photos");
  return done ? { ok: true } : { error: "This photo was changed, removed or already checked. Look at the page again." };
}

/** Shows the photo to the people on this person's running jobs. */
export async function approveProfilePhoto(_prev: FormState, formData: FormData): Promise<FormState> {
  return decide(formData, null);
}

/** Keeps the photo private, or takes down one already shown. The person reads the reason and can choose another. */
export async function rejectProfilePhoto(_prev: FormState, formData: FormData): Promise<FormState> {
  const reason = formData.get("reason");
  if (!isProfilePhotoRefusal(reason)) return { errors: { reason: "Choose a reason" } };
  return decide(formData, reason);
}
