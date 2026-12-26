import { NextRequest, NextResponse } from "next/server";
import { recordAudit } from "@ride/db";
import { BLOCK_TEXT, deleteAccount, type DeletionBlock } from "@ride/db/account-deletion";
import { verifyOtp } from "@ride/db/otp";
import { isReviewPhone } from "@ride/db/review";
import { prisma } from "@/lib/prisma";
import { parseBody } from "@/lib/validate";
import { accountDeleteSchema } from "@/lib/auth-schemas";
import { maskPhone } from "@/lib/phone";
import { otpVerifyPhoneLimiter } from "@/lib/rate-limit";
import { signInAddressLimit } from "@/lib/shared-limit";
import { getClientIp } from "@/lib/client-ip";
import { photoStore } from "@/lib/photo-store";
import { ok, unauthorized } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import { logger } from "@/lib/logger";

function refused(blocks: DeletionBlock[]) {
  return NextResponse.json(
    { success: false, error: BLOCK_TEXT[blocks[0]], blocks: blocks.map((code) => ({ code, text: BLOCK_TEXT[code] })) },
    { status: blocks[0] === "NOT_FOUND" ? 404 : 409 }
  );
}

/**
 * Deletes the account behind a phone number (ADR 0019, threat model AD-1 to AD-5).
 *
 * The proof is a code sent to that phone a moment ago, not a signed-in session: a copied
 * access token must not be able to erase someone, and a person who no longer has the app
 * uses the same route from /delete-account. It has sign-in's limits, and every wrong code
 * gets sign-in's one message.
 */
export const POST = withErrorHandler(async (req: NextRequest) => {
  const ip = getClientIp(req);
  await signInAddressLimit(ip);
  const { phone, code, from } = await parseBody(req, accountDeleteSchema);
  otpVerifyPhoneLimiter.hit(phone);

  const proof = await verifyOtp(prisma, phone, code);
  if (!proof.ok) {
    await recordAudit(prisma, {
      action: "account.delete.refused",
      entityType: "User",
      ip,
      detail: { channel: from, reason: proof.reason, phone: maskPhone(phone) },
    });
    return unauthorized("Invalid or expired code");
  }

  // Never created here, unlike sign-in: a number without an account has nothing to delete.
  const user = await prisma.user.findUnique({ where: { phone }, select: { id: true, role: true } });
  if (!user) return refused(["NOT_FOUND"]);
  // Deleting works for a reviewer as it does for anyone, from the customer's account. The review
  // driver is approved by hand, and without it the next reviewer has no way in (ADR 0022, RV-5).
  if (user.role === "DRIVER" && isReviewPhone(phone)) {
    return NextResponse.json(
      { success: false, error: "This review driver account stays open for the next review. To test deletion, use the review customer account." },
      { status: 409 }
    );
  }

  const result = await deleteAccount(prisma, user, { channel: from, ip });
  if (!result.deleted) {
    await recordAudit(prisma, {
      actorUserId: user.id,
      actorRole: user.role,
      action: "account.delete.refused",
      entityType: "User",
      entityId: user.id,
      ip,
      detail: { channel: from, blocks: result.blocks },
    });
    return refused(result.blocks);
  }

  // The account is gone whatever happens to a file. One that could not be removed leaves its key
  // in the audit log, or nothing in the database would know the photo exists.
  for (const key of result.photoKeys) {
    try {
      const store = photoStore();
      if (!store) throw new Error("no photo store");
      await store.remove(key);
    } catch (error) {
      logger.error(`Account deletion left a photo behind: ${error instanceof Error ? error.message : "unknown"}`);
      await recordAudit(prisma, {
        actorUserId: user.id,
        action: "account.delete.photo_left",
        entityType: "User",
        entityId: user.id,
        detail: { key },
      });
    }
  }
  logger.info(`Account ${user.id} deleted by its owner`);
  return ok({ deleted: true });
});
