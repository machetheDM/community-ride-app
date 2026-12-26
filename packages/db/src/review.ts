import type { Prisma } from "./generated/prisma/index";

/**
 * The accounts Google's app reviewers sign in with (ADR 0022, threat model RV-1 to RV-6).
 *
 * Google asks for sign-in details that always work, from anywhere, without a one-time code.
 * Ours is a code by SMS to a South African mobile, which no reviewer has. So two numbers sign
 * in with a fixed code, and four things keep that from being a hole:
 *
 * - **The numbers cannot belong to anyone.** After +27 a real number never starts with 0, so
 *   `+27 099 …` reaches no phone and collides with nobody's account. The number itself marks the
 *   account: nothing has to be remembered in a column, and nothing can turn a person into one.
 * - **Off unless configured.** `REVIEW_SIGN_IN` names the two numbers and the code. Unset or
 *   unreadable, they are refused like any other number that is not a South African mobile.
 * - **Every sign-in rule still applies**: the send cap, five guesses, the lockout, the audit rows.
 *   The fixed code only takes the place of the random one, and no SMS is sent.
 * - **They live in a world of their own.** A review customer is matched only with the review
 *   driver, and nothing they do reaches a store, a pharmacy, an Errand Agent or a passenger.
 */

export const REVIEW_PREFIX = "+27099";
const REVIEW_NUMBER = /^\+27099\d{6}$/;
/** As a reviewer types it after the +27 on the screen, and as `REVIEW_SIGN_IN` holds it. */
const TYPED = /^(?:\+?27)?(099\d{6})$/;

export function isReviewPhone(phone: string | null | undefined): boolean {
  return typeof phone === "string" && REVIEW_NUMBER.test(phone);
}

/** `099 123 456` or `+27 099 123 456` as `+27099123456`; null for anything else. */
export function normaliseReviewPhone(input: string): string | null {
  const match = TYPED.exec(input.trim().replace(/[\s\-().]/g, ""));
  return match ? `+27${match[1]}` : null;
}

export interface ReviewSignIn {
  customer: string;
  driver: string;
  code: string;
}

/**
 * `REVIEW_SIGN_IN` is `customer,driver:code`, for example the shape `099NNNNNN,099NNNNNN:CCCCCC`.
 * Anything else, including one number used twice or a code of one repeated digit, is off: a
 * setting nobody can read must never open a door.
 */
export function reviewSignInFromEnv(
  env: { REVIEW_SIGN_IN?: string; [name: string]: string | undefined } = process.env
): ReviewSignIn | null {
  const match = /^([^,:]+),([^,:]+):(\d{6})$/.exec(env.REVIEW_SIGN_IN?.trim() ?? "");
  if (!match) return null;
  const customer = normaliseReviewPhone(match[1]);
  const driver = normaliseReviewPhone(match[2]);
  const code = match[3];
  if (!customer || !driver || customer === driver || /^(\d)\1+$/.test(code)) return null;
  return { customer, driver, code };
}

/** The fixed code for this number, or null when it is not a review number switched on here. */
export function reviewCodeFor(phone: string, config: ReviewSignIn | null = reviewSignInFromEnv()): string | null {
  if (!config || !isReviewPhone(phone)) return null;
  return phone === config.customer || phone === config.driver ? config.code : null;
}

/** Everyone but the review accounts: for figures that count real business only. */
export const REAL_PEOPLE = { phone: { not: { startsWith: REVIEW_PREFIX } } } satisfies Prisma.UserWhereInput;

/** The people this account may be matched with: reviewers with reviewers, everyone else with everyone else. */
export function sameWorld(review: boolean | undefined): Prisma.UserWhereInput {
  return review ? { phone: { startsWith: REVIEW_PREFIX } } : REAL_PEOPLE;
}

/** What a reviewer reads where the next step would reach a real shop or passenger. */
export const REVIEW_STOP =
  "This is a review account, so it stops here: the next step would reach a real shop or passenger.";
