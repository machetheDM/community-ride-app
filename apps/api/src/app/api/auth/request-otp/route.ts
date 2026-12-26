import { NextRequest, NextResponse } from "next/server";
import { issueOtp, smsTransportFromEnv, SmsSendError } from "@ride/db/otp";
import { reviewCodeFor } from "@ride/db/review";
import { prisma } from "@/lib/prisma";
import { parseBody } from "@/lib/validate";
import { otpRequestSchema } from "@/lib/auth-schemas";
import { maskPhone } from "@/lib/phone";
import { otpSendPhoneLimiter } from "@/lib/rate-limit";
import { signInAddressLimit } from "@/lib/shared-limit";
import { getClientIp } from "@/lib/client-ip";
import { ok } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import { logger } from "@/lib/logger";

/**
 * Sends a sign-in code. The address limit runs in `proxy.ts` per instance and here
 * for the whole service (`signInAddressLimit`, in Postgres); the phone limits run
 * here, once the body says which phone, and the database send cap and the
 * platform's daily ceiling (AU-9) in `issueOtp`.
 */
export const POST = withErrorHandler(async (req: NextRequest) => {
  // Before anything else, and whatever the body says: when nothing can deliver a
  // code, the honest answer is that sign-in is unavailable. The old route answered
  // "OTP sent" in production with no provider, so every sign-in failed silently.
  const sms = smsTransportFromEnv();
  if (!sms) {
    logger.error("OTP requested but no SMS provider is configured (SMS_PROVIDER)");
    return NextResponse.json({ success: false, error: "SMS is not configured" }, { status: 503 });
  }

  await signInAddressLimit(getClientIp(req));
  const { phone } = await parseBody(req, otpRequestSchema);
  otpSendPhoneLimiter.hit(phone);

  let result;
  try {
    // Null for every number but the two Google's reviewers use (ADR 0022).
    result = await issueOtp(prisma, phone, { sms, reviewCode: reviewCodeFor(phone) ?? undefined });
  } catch (error) {
    // The provider refused or did not answer. Never "sent": the code was burned and
    // the person tries again. The error names the failure, never the code.
    if (!(error instanceof SmsSendError)) throw error;
    logger.error(`OTP not sent to ${maskPhone(phone)}: ${error.message}`);
    return NextResponse.json(
      { success: false, error: "We could not send the code just now. Please try again in a minute." },
      { status: 503, headers: { "Retry-After": "60" } }
    );
  }

  if (!result.ok && result.reason === "platform_ceiling") {
    // AU-9: the platform's daily ceiling. Not this person's doing, so not a 429.
    logger.error("OTP refused: the platform's daily SMS ceiling is reached (SMS_DAILY_CEILING)");
    return NextResponse.json(
      { success: false, error: "Sign-in codes are paused for today. Please try again later." },
      { status: 503, headers: { "Retry-After": String(result.retryAfterSeconds) } }
    );
  }
  if (!result.ok) {
    logger.warn(`OTP send cap reached for ${maskPhone(phone)}`);
    return NextResponse.json(
      { success: false, error: "Too many codes requested for this number. Please try again later." },
      { status: 429, headers: { "Retry-After": String(result.retryAfterSeconds) } }
    );
  }

  logger.info(`OTP issued for ${maskPhone(phone)}`);

  return ok({
    message: "OTP sent",
    expiresIn: 600,
    // Only on a developer's machine, where the console transport prints it too.
    // The Docker image sets NODE_ENV=production, so a deployed build never does.
    ...(process.env.NODE_ENV === "development" ? { code: result.code } : {}),
  });
});
