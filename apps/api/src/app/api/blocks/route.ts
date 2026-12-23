import { NextRequest } from "next/server";
import { requireViewer } from "@/lib/actor";
import { blockPerson, myBlocks } from "@/lib/blocks";
import { withErrorHandler } from "@/lib/handler";
import { reportLimiter } from "@/lib/rate-limit";
import { created, ok } from "@/lib/response";
import { blockSchema, parseBody } from "@/lib/validate";

/** The people the caller has blocked. Never who has blocked them. */
export const GET = withErrorHandler(async (req: NextRequest) => {
  const viewer = await requireViewer(req);
  return ok(await myBlocks(viewer.userId));
});

/** Blocks the other person on one of the caller's jobs (ADR 0021). The body names a job, never a person. */
export const POST = withErrorHandler(async (req: NextRequest) => {
  const viewer = await requireViewer(req);
  reportLimiter.hit(viewer.userId);
  const { job, id, about } = await parseBody(req, blockSchema);
  return created(await blockPerson(viewer, job, id, about));
});
