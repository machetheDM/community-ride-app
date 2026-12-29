import { NextRequest, NextResponse } from "next/server";
import { requireViewer } from "@/lib/actor";
import { photoResponse } from "@/lib/errands";
import { withErrorHandler } from "@/lib/handler";
import { PROFILE_PHOTO_ROLES, readJobPhoto } from "@/lib/profile-photo";
import { blockSchema, parseQuery } from "@/lib/validate";

/**
 * The checked photo of the other person on one of the caller's running jobs (threat model PP-1).
 * The address names a job, never a person: `?job=RIDE&id=…`, or `?job=ORDER&id=…&about=RIDER`.
 */
export const GET = withErrorHandler(async (req: NextRequest) => {
  const viewer = await requireViewer(req, ...PROFILE_PHOTO_ROLES);
  const { job, id, about } = parseQuery(req, blockSchema);
  const bytes = await readJobPhoto(viewer, job, id, about);
  // Most people have no photo, so this is an ordinary answer and not an error in the log.
  return bytes ? photoResponse(bytes) : new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
});
