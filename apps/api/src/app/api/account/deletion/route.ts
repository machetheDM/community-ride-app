import { NextRequest } from "next/server";
import { BLOCK_TEXT, DELETED_ITEMS, deletionBlocks, KEPT_ITEMS, LEAVES_LATER } from "@ride/db/account-deletion";
import { prisma } from "@/lib/prisma";
import { requireActiveUser } from "@/lib/auth";
import { ok } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";

/**
 * What deleting this account would do, and what must be finished first (ADR 0019). The app
 * reads it before it sends a code, so nobody spends an SMS on a deletion that has to wait.
 */
export const GET = withErrorHandler(async (req: NextRequest) => {
  const user = await requireActiveUser(req);
  const blocks = await deletionBlocks(prisma, user.userId);
  return ok({
    blocks: blocks.map((code) => ({ code, text: BLOCK_TEXT[code] })),
    deleted: DELETED_ITEMS,
    kept: KEPT_ITEMS,
    later: LEAVES_LATER,
  });
});
