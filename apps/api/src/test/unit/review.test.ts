import { describe, expect, it, jest, afterEach } from "@jest/globals";
import { issueOtp, isSaMobile, normaliseSaMobile, verifyOtp, type SmsTransport } from "@ride/db/otp";
import { isReviewPhone, normaliseReviewPhone, reviewCodeFor, reviewSignInFromEnv } from "@ride/db/review";
import { toSaMobile as customerApp } from "../../../../customer-app/lib/phone";
import { toSaMobile as driverApp } from "../../../../driver-app/lib/phone";
import { otpRequestSchema, otpVerifySchema } from "@/lib/auth-schemas";
import { createFakeDb } from "./fakes/fake-db";

/** The numbers and the code Google's app reviewers sign in with (ADR 0022). Made up for these tests. */
const CUSTOMER = "+27099111222";
const DRIVER = "+27099333444";
const SETTING = "099111222,099333444:705526";
const env = process.env as Record<string, string | undefined>;

afterEach(() => {
  delete env.REVIEW_SIGN_IN;
});

describe("a review number", () => {
  it("is never a number a person can hold, and never one the portal takes", () => {
    for (const phone of [CUSTOMER, DRIVER]) {
      expect(isReviewPhone(phone)).toBe(true);
      expect(isSaMobile(phone)).toBe(false);
      expect(normaliseSaMobile(phone)).toBeNull();
    }
    expect(isReviewPhone("+27821234567")).toBe(false);
  });

  it.each(["099111222", "+27 099 111 222", "27099111222"])("is read from %p", (typed) => {
    expect(normaliseReviewPhone(typed)).toBe(CUSTOMER);
  });

  it.each(["0821234567", "09911122", "0991112223", "+27821234567", ""])("is not %p", (typed) => {
    expect(normaliseReviewPhone(typed)).toBeNull();
  });

  it.each([["customer app", customerApp], ["driver app", driverApp]])("can be typed in the %s", (_app, toSaMobile) => {
    expect(toSaMobile("099 111 222")).toBe(CUSTOMER);
    expect(toSaMobile("098 111 222")).toBeNull();
  });
});

describe("REVIEW_SIGN_IN", () => {
  it("names the two numbers and the code", () => {
    expect(reviewSignInFromEnv({ REVIEW_SIGN_IN: SETTING })).toEqual({ customer: CUSTOMER, driver: DRIVER, code: "705526" });
  });

  it.each([
    undefined,
    "",
    "on",
    "099111222:705526",
    "099111222,099111222:705526",
    "099111222,099333444:70552",
    "099111222,099333444:000000",
    // A real number must never get a fixed code, whoever writes the setting.
    "0821234567,099333444:705526",
    "099111222,0821234567:705526",
  ])("is off when it is %p", (value) => {
    expect(reviewSignInFromEnv({ REVIEW_SIGN_IN: value })).toBeNull();
  });
});

describe("the sign-in body", () => {
  it("refuses a review number while the switch is off, in the words any other number gets", () => {
    const refused = otpRequestSchema.safeParse({ phone: CUSTOMER });
    const foreign = otpRequestSchema.safeParse({ phone: "+44 20 7946 0958" });
    expect(refused.success).toBe(false);
    expect(refused.error?.issues).toEqual(foreign.error?.issues);
  });

  it("takes the two numbers it names and no other review number", () => {
    env.REVIEW_SIGN_IN = SETTING;
    expect(otpRequestSchema.parse({ phone: CUSTOMER }).phone).toBe(CUSTOMER);
    expect(otpVerifySchema.parse({ phone: DRIVER, code: "705526" }).phone).toBe(DRIVER);
    expect(otpRequestSchema.safeParse({ phone: "+27099999999" }).success).toBe(false);
    expect(otpRequestSchema.parse({ phone: "0821234567" }).phone).toBe("+27821234567");
  });

  it("gives a fixed code to nobody else", () => {
    env.REVIEW_SIGN_IN = SETTING;
    expect(reviewCodeFor(CUSTOMER)).toBe("705526");
    expect(reviewCodeFor("+27821234567")).toBeNull();
    expect(reviewCodeFor("+27099999999")).toBeNull();
  });
});

describe("the fixed code", () => {
  const send = jest.fn<SmsTransport["send"]>(async () => undefined);
  const now = new Date(Date.UTC(2026, 11, 26, 8));
  const issue = (db: ReturnType<typeof createFakeDb>, phone = CUSTOMER) =>
    issueOtp(db, phone, { sms: { send }, now, reviewCode: "705526", dailyCeiling: 0 });

  it("signs in without an SMS, even when the day's messages are used up", async () => {
    const db = createFakeDb();
    expect(await issue(db)).toMatchObject({ ok: true });
    expect(send).not.toHaveBeenCalled();
    expect(await verifyOtp(db, CUSTOMER, "705526", { now })).toEqual({ ok: true });
  });

  it("works once per request, so every sign-in passes the send cap", async () => {
    const db = createFakeDb();
    await issue(db);
    await verifyOtp(db, CUSTOMER, "705526", { now });
    expect((await verifyOtp(db, CUSTOMER, "705526", { now })).ok).toBe(false);
    await issue(db);
    await issue(db);
    expect(await issue(db)).toMatchObject({ ok: false, reason: "send_cap" });
  });

  it("is guessed no faster than a random one: five wrong guesses burn it", async () => {
    const db = createFakeDb();
    await issue(db);
    for (let i = 0; i < 5; i++) await verifyOtp(db, CUSTOMER, "111112", { now });
    expect((await verifyOtp(db, CUSTOMER, "705526", { now })).ok).toBe(false);
  });

  it("can never be given to a real number", async () => {
    await expect(issue(createFakeDb(), "+27821234567")).rejects.toThrow();
  });

  it("is needed for a review number: a random code would go nowhere", async () => {
    await expect(issueOtp(createFakeDb(), CUSTOMER, { sms: { send }, now })).rejects.toThrow();
  });
});
