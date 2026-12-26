/**
 * The number as the sign-in screen takes it, turned into the full +27 form.
 *
 * The screen shows a fixed "+27" and asks for the rest ("82 123 4567"), so most
 * people type nine digits. The API reads nine digits without a leading 0 as a
 * foreign number and refuses it, so the app sends the full number instead. A
 * leading 0, or a pasted +27 or 27, works too. Anything that is not nine digits
 * after the country code gives null, and the screen asks again.
 *
 * Pure, with a copy in the driver app; both are tested from
 * apps/api/src/test/unit/app-phone.test.ts.
 */
export function toSaMobile(input: string): string | null {
  let digits = input.replace(/\D/g, "");
  if (digits.startsWith("27") && digits.length === 11) digits = digits.slice(2);
  else if (digits.startsWith("0") && digits.length === 10) digits = digits.slice(1);
  // 099 and six digits is no real number: it is how Google's reviewers sign in (ADR 0022).
  if (!/^([6-8]\d{8}|099\d{6})$/.test(digits)) return null;
  return `+27${digits}`;
}

/**
 * A phone number as a screen may show it: the last four digits only ("••• ••• 4567").
 *
 * No screen shows anyone's full number (AGENTS.md, Refusals; R11). A call button
 * may still dial the number the API sent while a job is active; the number is
 * never printed. Pure, with a copy in the other app; tested from
 * apps/api/src/test/unit/app-phone.test.ts.
 */
export function maskPhone(phone?: string | null): string {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length < 4) return "";
  return `••• ••• ${digits.slice(-4)}`;
}
