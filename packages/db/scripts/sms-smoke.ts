/**
 * The owner's live test of the BulkSMS transport (gaps items 23 and 24, ADR 0016).
 * Run it through `scripts/sms-smoke.ps1`, which checks the keys file first.
 *
 *   npx tsx packages/db/scripts/sms-smoke.ts <keys file> check
 *   npx tsx packages/db/scripts/sms-smoke.ts <keys file> send +27XXXXXXXXX
 *
 * `check` reads the account's credit balance and daily quota (GET /v1/profile, free,
 * sends nothing). `send` sends ONE message, in the same words and through the same
 * code as a real sign-in, to the number given: it costs one credit and reaches a real
 * phone, so it is only ever run by the owner, to the owner's own number.
 *
 * The keys are read from the file named, and only BULKSMS_TOKEN_ID and
 * BULKSMS_TOKEN_SECRET from it; nothing is written anywhere, and neither key is
 * printed. The code sent is random and stored nowhere: it signs nobody in.
 */
import { randomInt } from "node:crypto";
import { readFileSync } from "node:fs";
import { parse } from "dotenv";
import { otpMessage } from "../src/otp";
import { maskPhone, normaliseSaMobile } from "../src/phone";
import { BULKSMS_TIMEOUT_MS, SmsSendError, bulksmsTransport } from "../src/sms-bulksms";

/** Read on 19 December 2026: https://www.bulksms.com/developer/json/v1/ ("Get profile"). */
const PROFILE_URL = "https://api.bulksms.com/v1/profile";

function keysFrom(file: string): { tokenId: string; tokenSecret: string } | null {
  const values = parse(readFileSync(file));
  const tokenId = values.BULKSMS_TOKEN_ID?.trim() ?? "";
  const tokenSecret = values.BULKSMS_TOKEN_SECRET?.trim() ?? "";
  return tokenId && tokenSecret ? { tokenId, tokenSecret } : null;
}

async function check(keys: { tokenId: string; tokenSecret: string }): Promise<number> {
  const authorization = `Basic ${Buffer.from(`${keys.tokenId}:${keys.tokenSecret}`, "utf8").toString("base64")}`;
  let res: Response;
  try {
    res = await fetch(PROFILE_URL, {
      headers: { Authorization: authorization, Accept: "application/json" },
      signal: AbortSignal.timeout(BULKSMS_TIMEOUT_MS),
    });
  } catch {
    console.error("No answer from BulkSMS (network or timeout). Nothing was sent.");
    return 1;
  }
  if (res.status === 401 || res.status === 403) {
    console.error(`BulkSMS refused the token (HTTP ${res.status}). Check both values in the keys file. Nothing was sent.`);
    return 1;
  }
  if (res.status !== 200) {
    console.error(`BulkSMS answered HTTP ${res.status}. Nothing was sent.`);
    return 1;
  }
  const profile = (await res.json().catch(() => null)) as {
    credits?: { balance?: number };
    quota?: { size?: number; remaining?: number };
  } | null;
  console.log("The token works. Nothing was sent.");
  console.log(`  Credits left:        ${profile?.credits?.balance ?? "unknown"}`);
  console.log(`  Daily quota (BulkSMS's own limit): ${profile?.quota?.remaining ?? "?"} of ${profile?.quota?.size ?? "?"} left today`);
  return 0;
}

async function send(keys: { tokenId: string; tokenSecret: string }, to: string): Promise<number> {
  const phone = normaliseSaMobile(to);
  if (!phone) {
    console.error("That is not a South African mobile number (+27 6, 7 or 8 and eight more digits). Nothing was sent.");
    return 1;
  }
  const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
  try {
    await bulksmsTransport(keys).send(phone, otpMessage(code));
  } catch (error) {
    if (error instanceof SmsSendError) {
      console.error(`Not sent: ${error.message}.`);
      if (error.failure === "timeout") console.error("It may still arrive: check the phone before trying again.");
      return 1;
    }
    throw error;
  }
  console.log(`BulkSMS accepted the message for ${maskPhone(phone)}.`);
  console.log(`The phone should show: "${otpMessage(code)}"`);
  console.log("Write down when it arrived (gaps item 24). This code signs nobody in.");
  return 0;
}

async function main(): Promise<number> {
  const [file, mode, to] = process.argv.slice(2);
  if (!file || (mode !== "check" && mode !== "send") || (mode === "send" && !to)) {
    console.error("Usage: sms-smoke.ts <keys file> check | send +27XXXXXXXXX");
    return 2;
  }
  const keys = keysFrom(file);
  if (!keys) {
    console.error("The keys file needs both BULKSMS_TOKEN_ID and BULKSMS_TOKEN_SECRET.");
    return 1;
  }
  return mode === "check" ? check(keys) : send(keys, to);
}

main().then(
  (code) => process.exit(code),
  () => {
    // Not the error itself: it could carry the request.
    console.error("The smoke test failed unexpectedly. Nothing more is known.");
    process.exit(1);
  }
);
