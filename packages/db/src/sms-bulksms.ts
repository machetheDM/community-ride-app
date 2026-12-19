import { isSaMobile, maskPhone } from "./phone";

/**
 * Sign-in codes through BulkSMS.com (ADR 0016, gaps item 23).
 *
 * Read on 19 December 2026 from BulkSMS's JSON REST API reference,
 * https://www.bulksms.com/developer/json/v1/ (OpenAPI 3.0.3, "BulkSMS JSON REST API"
 * v1.1.0, the spec it renders: https://www.bulksms.com/developer/json/v1/openapi.yaml),
 * and its error list, https://www.bulksms.com/developer/json/v1/errors/ :
 *
 * - Send: `POST https://api.bulksms.com/v1/messages`, `Content-Type: application/json`,
 *   body `{ "to": "+447700900000", "body": "..." }`; `to` and `body` are the only
 *   required fields. Success is `201` with an array of Message objects (`id`, `status`).
 * - Auth: HTTP Basic, "the token ID as the username and the token secret as the
 *   password", sent preemptively on every request.
 * - Errors are `{ type, title, status, detail? }`: 400 bad-request, 401
 *   authentication-required or -failed, 403 insufficient-credits, -quota or
 *   authorisation-failed, 429 or 503 unavailable, 500 internal-server-error.
 *
 * What goes to BulkSMS is the number and the text, nothing else (ADR 0016's exception
 * to non-negotiable 5): no `from`, no `userSuppliedId`, no template fields. One request,
 * a five-second timeout and no retry, because a retry is a second paid message and the
 * person's own "resend" is the retry, counted by the send cap.
 *
 * Nothing here logs the text (it holds the code), the full number, the token or the
 * provider's `detail` (a 400's detail can quote the request body).
 */

export const BULKSMS_SEND_URL = "https://api.bulksms.com/v1/messages";
export const BULKSMS_TIMEOUT_MS = 5_000;
/** One GSM-7 segment. A longer text is two paid messages. */
export const SMS_MAX_LENGTH = 160;

/** Why a send failed, for the caller's answer and the logs. Never carries the code. */
export type SmsFailure =
  /** The token was refused (401) or not allowed to send (403 authorisation-failed). */
  | "auth"
  /** The account has no credits or quota left (403). Top up at BulkSMS. */
  | "credits"
  /** BulkSMS refused this message (400), or the number or text failed our own check. */
  | "rejected"
  /** No answer within the timeout. The message may still have been sent. */
  | "timeout"
  /** BulkSMS is busy or down (429, 5xx), or the network failed. */
  | "unavailable";

/**
 * A send that did not go through. The message is safe to log: it names the provider,
 * the failure and the HTTP status, never the code, the number or the token.
 */
export class SmsSendError extends Error {
  constructor(
    readonly failure: SmsFailure,
    readonly status?: number
  ) {
    super(`SMS not sent: ${failure}${status !== undefined ? ` (HTTP ${status})` : ""}`);
    this.name = "SmsSendError";
  }
}

export interface BulkSmsOptions {
  tokenId: string;
  tokenSecret: string;
  /** Injected by tests, which never reach the network (`apps/api/src/test/setup.ts`). */
  fetch?: typeof fetch;
  timeoutMs?: number;
  log?: Pick<Console, "info" | "warn" | "error">;
}

/** Only what one SMS carries: letters, digits, spaces and plain punctuation. */
const PLAIN_TEXT = /^[A-Za-z0-9 .,:;!?'()\-]*$/;

interface ProblemBody {
  type?: unknown;
  title?: unknown;
}

/** The last part of an error `type` URL ("insufficient-credits"), never `detail`. */
function problemKind(body: ProblemBody | null): string {
  const type = typeof body?.type === "string" ? body.type : "";
  return type.split(/[#/]/).filter(Boolean).pop() ?? "";
}

function failureFor(status: number, kind: string): SmsFailure {
  if (status === 401) return "auth";
  if (status === 403) return kind === "authorisation-failed" ? "auth" : "credits";
  if (status === 429 || status >= 500) return "unavailable";
  return "rejected";
}

async function readJson(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

export function bulksmsTransport(options: BulkSmsOptions) {
  const tokenId = options.tokenId.trim();
  const tokenSecret = options.tokenSecret.trim();
  if (!tokenId || !tokenSecret) throw new Error("BulkSMS needs a token id and a token secret");

  const doFetch = options.fetch ?? fetch;
  const timeoutMs = options.timeoutMs ?? BULKSMS_TIMEOUT_MS;
  const log = options.log ?? console;
  // Built once; never logged, never part of an error.
  const authorization = `Basic ${Buffer.from(`${tokenId}:${tokenSecret}`, "utf8").toString("base64")}`;

  return {
    async send(to: string, text: string): Promise<void> {
      // Checked here as well as in `issueOtp`: a malformed number or a two-part text
      // is refused before anything is paid for.
      if (!isSaMobile(to)) {
        log.warn("[sms:bulksms] refused before sending: not a South African mobile number");
        throw new SmsSendError("rejected");
      }
      if (text.length === 0 || text.length > SMS_MAX_LENGTH || !PLAIN_TEXT.test(text)) {
        log.warn("[sms:bulksms] refused before sending: the text is not one plain SMS");
        throw new SmsSendError("rejected");
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      let res: Response;
      try {
        res = await doFetch(BULKSMS_SEND_URL, {
          method: "POST",
          headers: {
            Authorization: authorization,
            "Content-Type": "application/json",
            Accept: "application/json",
          },
          body: JSON.stringify({ to, body: text }),
          signal: controller.signal,
          redirect: "error",
        });
      } catch {
        // The error itself is not logged: a fetch error can carry the request.
        if (controller.signal.aborted) {
          log.warn(`[sms:bulksms] no answer within ${timeoutMs} ms for ${maskPhone(to)}`);
          throw new SmsSendError("timeout");
        }
        log.warn(`[sms:bulksms] network failure sending to ${maskPhone(to)}`);
        throw new SmsSendError("unavailable");
      } finally {
        clearTimeout(timer);
      }

      const body = await readJson(res);

      if (res.status === 201) {
        const first = Array.isArray(body) ? (body[0] as { id?: unknown; status?: { type?: unknown } }) : null;
        const id = typeof first?.id === "string" ? first.id : "unknown";
        const state = typeof first?.status?.type === "string" ? first.status.type : "unknown";
        log.info(`[sms:bulksms] accepted for ${maskPhone(to)}: message ${id}, ${state}`);
        return;
      }

      const kind = problemKind(body as ProblemBody | null);
      const failure = failureFor(res.status, kind);
      const detail = `for ${maskPhone(to)}: HTTP ${res.status} ${kind || "no error type"}`;
      // A refused token or an empty balance stops every sign-in: a person must act.
      // infra/gcp/monitoring.tf alerts on this exact prefix.
      if (failure === "auth" || failure === "credits") log.error(`[sms:bulksms] needs a person (${failure}) ${detail}`);
      else log.warn(`[sms:bulksms] refused ${detail}`);
      throw new SmsSendError(failure, res.status);
    },
  };
}
