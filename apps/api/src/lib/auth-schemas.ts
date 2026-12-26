import { z } from "zod";
import { normaliseReviewPhone, reviewCodeFor } from "@ride/db/review";
import { normaliseSaMobile } from "./phone";

/**
 * Request bodies for the sign-in routes.
 *
 * Kept apart from `validate.ts` so the sign-in rules change in one place. The
 * phone schema there accepted any country code (it prefixed whatever digits it
 * was given with `+`), which is the toll-fraud opening in threat model AU-3. This
 * one accepts South African mobiles only and normalises them, so `0821234567` and
 * `+27 82 123 4567` reach the database as the same `+27821234567` and share one
 * send cap and one lockout.
 *
 * The one addition: the two numbers Google's reviewers use, while `REVIEW_SIGN_IN` names them
 * (ADR 0022). Switched off, they are refused with the same words as any other number.
 */
export const signInPhoneSchema = z
  .string({ error: "Phone number is required" })
  .max(32, "Enter a South African mobile number, such as 082 123 4567")
  .transform((value, ctx) => {
    const phone = normaliseSaMobile(value) ?? reviewPhone(value);
    if (!phone) {
      ctx.addIssue({ code: "custom", message: "Enter a South African mobile number, such as 082 123 4567" });
      return z.NEVER;
    }
    return phone;
  });

function reviewPhone(value: string): string | null {
  const phone = normaliseReviewPhone(value);
  return phone && reviewCodeFor(phone) ? phone : null;
}

export const otpRequestSchema = z.object({
  phone: signInPhoneSchema,
});

/**
 * A refresh token as the apps send it back. Only the length is bounded here; the
 * shape is checked by `@ride/db/refresh`, which answers a malformed token exactly
 * as it answers an unknown one.
 */
export const refreshTokenSchema = z.object({
  refreshToken: z.string({ error: "Sign in again" }).min(1, "Sign in again").max(128, "Sign in again"),
});

export const otpVerifySchema = z.object({
  phone: signInPhoneSchema,
  code: z.string({ error: "Enter the 6-digit code" }).regex(/^\d{6}$/, "Enter the 6-digit code"),
});

/** Deleting an account: a fresh code to the phone is the proof (ADR 0019). */
export const accountDeleteSchema = otpVerifySchema.extend({
  from: z.enum(["app", "web"]).default("app"),
});
