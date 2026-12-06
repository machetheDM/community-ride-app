import { describe, expect, it } from "@jest/globals";
import { toSaMobile as customerApp } from "../../../../customer-app/lib/phone";
import { toSaMobile as driverApp } from "../../../../driver-app/lib/phone";
// The schema POST /api/auth/request-otp parses its body with.
import { otpRequestSchema } from "@/lib/auth-schemas";

/**
 * The apps' sign-in screens show "+27" and ask for the nine digits after it.
 * Sent as typed, those nine digits were refused by the API, so nobody who did as
 * the screen asked could sign in (found preparing the phone test, 6 December 2026).
 */
describe.each([
  ["customer app", customerApp],
  ["driver app", driverApp],
])("the %s's number", (_app, toSaMobile) => {
  it.each([
    ["82 123 4567", "+27821234567"],
    ["821234567", "+27821234567"],
    ["082 123 4567", "+27821234567"],
    ["+27 82 123 4567", "+27821234567"],
    ["27821234567", "+27821234567"],
    ["0830000004", "+27830000004"],
  ])("reads %s as %s", (typed, full) => {
    expect(toSaMobile(typed)).toBe(full);
  });

  it.each(["", "12345", "82 123 456", "0821234567890", "+44 20 7946 0958", "512345678"])("refuses %p", (typed) => {
    expect(toSaMobile(typed)).toBeNull();
  });

  it("sends what the API accepts, where the nine digits alone were refused", () => {
    expect(otpRequestSchema.safeParse({ phone: "821234567" }).success).toBe(false);
    expect(otpRequestSchema.safeParse({ phone: toSaMobile("82 123 4567") }).success).toBe(true);
  });
});
