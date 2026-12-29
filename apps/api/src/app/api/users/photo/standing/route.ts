import { NextRequest } from "next/server";
import { requireActiveUser } from "@/lib/auth";
import { withErrorHandler } from "@/lib/handler";
import { photoStanding, PROFILE_PHOTO_ROLES } from "@/lib/profile-photo";
import { ok } from "@/lib/response";

/** Whether the people on the caller's jobs see their photo yet, and if our team refused it, why (PP-6). */
export const GET = withErrorHandler(async (req: NextRequest) => {
  const user = await requireActiveUser(req, ...PROFILE_PHOTO_ROLES);
  return ok(await photoStanding(user.userId));
});
