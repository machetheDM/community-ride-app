import { NextRequest } from "next/server";
import { requireActiveUser } from "@/lib/auth";
import { photoResponse } from "@/lib/errands";
import { NotFoundError } from "@/lib/errors";
import { withErrorHandler } from "@/lib/handler";
import { PROFILE_PHOTO_ROLES, profilePhotoSchema, readProfilePhoto, removeProfilePhoto, setProfilePhoto } from "@/lib/profile-photo";
import { ok } from "@/lib/response";
import { profilePhotoLimit } from "@/lib/shared-limit";
import { parseBody } from "@/lib/validate";

/**
 * The signed-in person's own profile photo (threat model PP-1 to PP-8). There is no id in the
 * address on purpose. The other person's on a running job is `/api/job-photo`, which takes the job.
 */
export const GET = withErrorHandler(async (req: NextRequest) => {
  const user = await requireActiveUser(req, ...PROFILE_PHOTO_ROLES);
  const bytes = await readProfilePhoto(user.userId);
  if (!bytes) throw new NotFoundError("Photo");
  return photoResponse(bytes);
});

export const PUT = withErrorHandler(async (req: NextRequest) => {
  const user = await requireActiveUser(req, ...PROFILE_PHOTO_ROLES);
  await profilePhotoLimit(user.userId);
  const { image, forJobs } = await parseBody(req, profilePhotoSchema);
  return ok(await setProfilePhoto(user, image, forJobs));
});

export const DELETE = withErrorHandler(async (req: NextRequest) => {
  const user = await requireActiveUser(req, ...PROFILE_PHOTO_ROLES);
  return ok(await removeProfilePhoto(user));
});
