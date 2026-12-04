import { NextRequest } from "next/server";
import { recordAudit } from "@ride/db";
import { revokeRefreshFamilyOf } from "@ride/db/refresh";
import { prisma } from "@/lib/prisma";
import { parseBody } from "@/lib/validate";
import { refreshTokenSchema } from "@/lib/auth-schemas";
import { getClientIp } from "@/lib/client-ip";
import { ok } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";

/**
 * Signs this device out: revokes the refresh-token family the presented token
 * belongs to (ADR 0010).
 *
 * Holding the refresh token is the authority, as it is for an exchange; no access
 * token is asked for, because it may have expired by the time someone taps "Sign
 * out". The answer is the same whether or not anything was revoked, so the route
 * says nothing about which tokens exist. The access token this device last held
 * lives out its fifteen minutes; the app deletes it, and sign-out-everywhere is
 * the immediate option when a token may have been copied.
 */
export const POST = withErrorHandler(async (req: NextRequest) => {
  const { refreshToken } = await parseBody(req, refreshTokenSchema);

  const revoked = await revokeRefreshFamilyOf(prisma, refreshToken);
  if (revoked) {
    await recordAudit(prisma, {
      actorUserId: revoked.userId,
      action: "auth.logout",
      entityType: "RefreshTokenFamily",
      entityId: revoked.familyId,
      ip: getClientIp(req),
      detail: { channel: "api" },
    });
  }

  return ok({ message: "Signed out" });
});
