import { NextRequest } from "next/server";
import { recordAudit } from "@ride/db";
import { signOutEverywhere } from "@ride/db/refresh";
import { prisma } from "@/lib/prisma";
import { requireActiveUser } from "@/lib/auth";
import { getClientIp } from "@/lib/client-ip";
import { ok } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";

/**
 * Signs the caller out on every device: for a lost phone, or a token the user
 * thinks was copied.
 *
 * In one transaction it increments `User.tokenVersion` and revokes every live
 * refresh-token family (`@ride/db/refresh`). The bump ends every access token at
 * its next request, because `requireActiveUser` compares the version on each
 * one, and ends the user's merchant-portal sessions, which carry it too. The
 * revoked families mean no device can mint a new access token afterwards.
 */
export const POST = withErrorHandler(async (req: NextRequest) => {
  const caller = await requireActiveUser(req);

  const { tokenVersion, familiesRevoked } = await signOutEverywhere(prisma, caller.userId);

  await recordAudit(prisma, {
    actorUserId: caller.userId,
    actorRole: caller.role,
    action: "auth.logout_all",
    entityType: "User",
    entityId: caller.userId,
    ip: getClientIp(req),
    detail: { channel: "api", tokenVersion, familiesRevoked },
  });

  return ok({ message: "Signed out on every device" });
});
