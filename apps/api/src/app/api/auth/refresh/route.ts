import { NextRequest, NextResponse } from "next/server";
import { recordAudit } from "@ride/db";
import { rotateRefreshToken, type RefreshFailure } from "@ride/db/refresh";
import { prisma } from "@/lib/prisma";
import { parseBody } from "@/lib/validate";
import { refreshTokenSchema } from "@/lib/auth-schemas";
import { getClientIp } from "@/lib/client-ip";
import { ok, unauthorized } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import { ACCESS_TOKEN_TTL_SECONDS, signAuthToken } from "@/lib/auth";
import { logger } from "@/lib/logger";
import { photoVersion } from "@/lib/profile-photo";

/**
 * Exchanges a refresh token for a new access token and the next refresh token
 * (ADR 0010, threat model AU-4). The address limit runs in `proxy.ts`.
 *
 * Every outcome is audited. A refused exchange answers 401 with one message,
 * whatever the reason, except a suspension (403, with the same words verify-otp
 * uses): the caller held a genuine token, and a suspended driver needs to know to
 * call support rather than sign in again. The apps sign out on either.
 */
const SIGN_IN_AGAIN = "Your session has ended. Please sign in again.";

const AUDIT_ACTION: Record<RefreshFailure, string> = {
  malformed: "auth.refresh.fail",
  unknown: "auth.refresh.fail",
  revoked: "auth.refresh.fail",
  expired: "auth.refresh.fail",
  version: "auth.refresh.fail",
  inactive: "auth.refresh.fail",
  // Its own action, so an alert or a weekly count can find it without parsing detail.
  reuse: "auth.refresh.reuse",
};

export const POST = withErrorHandler(async (req: NextRequest) => {
  const { refreshToken } = await parseBody(req, refreshTokenSchema);
  const ip = getClientIp(req);

  const result = await rotateRefreshToken(prisma, refreshToken);

  if (!result.ok) {
    await recordAudit(prisma, {
      actorUserId: result.user?.id ?? null,
      actorRole: result.user?.role ?? null,
      action: AUDIT_ACTION[result.reason],
      entityType: "RefreshTokenFamily",
      entityId: result.familyId ?? null,
      ip,
      detail: { channel: "api", reason: result.reason },
    });
    if (result.reason === "reuse") {
      logger.warn(`Refresh token reused; family ${result.familyId} revoked`);
    }
    if (result.reason === "inactive") {
      return NextResponse.json(
        { success: false, error: "This account has been suspended. Please contact support." },
        { status: 403 }
      );
    }
    return unauthorized(SIGN_IN_AGAIN);
  }

  const { user } = result;
  const token = signAuthToken({ userId: user.id, phone: user.phone, role: user.role, tokenVersion: user.tokenVersion });

  await recordAudit(prisma, {
    actorUserId: user.id,
    actorRole: user.role,
    action: "auth.refresh.ok",
    entityType: "RefreshTokenFamily",
    entityId: result.familyId,
    ip,
    detail: { channel: "api" },
  });

  return ok({
    token,
    refreshToken: result.token,
    expiresIn: ACCESS_TOKEN_TTL_SECONDS,
    user: { id: user.id, name: user.name, phone: user.phone, role: user.role, avatar: photoVersion(user.avatar) },
  });
});
