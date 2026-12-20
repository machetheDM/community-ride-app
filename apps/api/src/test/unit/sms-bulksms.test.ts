import { describe, it, expect, jest } from "@jest/globals";
import { BULKSMS_SEND_URL, SmsSendError, bulksmsTransport } from "../../../../../packages/db/src/sms-bulksms";

/**
 * The BulkSMS transport (ADR 0016, gaps item 23) with an injected fetch. Nothing here
 * reaches the network: every request goes to a stand-in that records it and answers
 * the way BulkSMS's API reference says it does (read 19 December 2026).
 */

const PHONE = "+27821234567";
const TOKEN_ID = "test-token-id";
const TOKEN_SECRET = "test-token-secret";
const TEXT = "Kasi Move: your sign-in code is 123456. It expires in 10 minutes. Never share it.";

interface Recorded {
  url: string;
  init: RequestInit;
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

/** A fetch stand-in that answers with `reply` and records every request. */
function stubFetch(reply: (init: RequestInit) => Promise<Response>) {
  const calls: Recorded[] = [];
  const fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return reply(init ?? {});
  }) as typeof globalThis.fetch;
  return { fetch, calls };
}

/** Collects every log line, to show that no code, number or token is in one. */
function captureLog() {
  const lines: string[] = [];
  const write = (...args: unknown[]) => void lines.push(args.map(String).join(" "));
  return { log: { info: write, warn: write, error: write }, lines };
}

function expectNothingSecret(lines: string[]) {
  const all = lines.join("\n");
  expect(all).not.toContain("123456");
  expect(all).not.toContain(PHONE);
  expect(all).not.toContain(TOKEN_ID);
  expect(all).not.toContain(TOKEN_SECRET);
  expect(all).not.toContain(Buffer.from(`${TOKEN_ID}:${TOKEN_SECRET}`).toString("base64"));
}

async function failureOf(promise: Promise<unknown>): Promise<SmsSendError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof SmsSendError) return error;
    throw error;
  }
  throw new Error("expected the send to fail");
}

const ACCEPTED = [{ id: "12345", type: "SENT", to: PHONE, status: { id: "ACCEPTED.null", type: "ACCEPTED" } }];

describe("bulksmsTransport", () => {
  it("sends one POST with Basic auth and only the number and the text", async () => {
    const { fetch, calls } = stubFetch(async () => json(201, ACCEPTED));
    const { log, lines } = captureLog();
    await bulksmsTransport({ tokenId: TOKEN_ID, tokenSecret: TOKEN_SECRET, fetch, log }).send(PHONE, TEXT);

    expect(calls).toHaveLength(1);
    const [{ url, init }] = calls;
    expect(url).toBe(BULKSMS_SEND_URL);
    expect(url).toBe("https://api.bulksms.com/v1/messages");
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers.Authorization).toBe(`Basic ${Buffer.from(`${TOKEN_ID}:${TOKEN_SECRET}`).toString("base64")}`);
    expect(headers["Content-Type"]).toBe("application/json");
    // ADR 0016: the number and the code's text, nothing else.
    expect(JSON.parse(String(init.body))).toEqual({ to: PHONE, body: TEXT });
    expect(init.signal).toBeDefined();

    expect(lines.join("\n")).toContain("message 12345");
    expectNothingSecret(lines);
  });

  it("refuses bad credentials (401) as an auth failure, logged as an error without the token", async () => {
    const { fetch } = stubFetch(async () =>
      json(401, {
        type: "https://developer.bulksms.com/json/v1/errors#authentication-failed",
        title: "Authentication Failed",
        status: 401,
        detail: "Credentials test-token-id were not accepted",
      })
    );
    const { log, lines } = captureLog();
    const error = await failureOf(bulksmsTransport({ tokenId: TOKEN_ID, tokenSecret: TOKEN_SECRET, fetch, log }).send(PHONE, TEXT));
    expect(error.failure).toBe("auth");
    expect(error.status).toBe(401);
    expect(error.message).toBe("SMS not sent: auth (HTTP 401)");
    expect(lines.join("\n")).toContain("authentication-failed");
    // The provider's `detail` is never logged: it can echo what was sent.
    expect(lines.join("\n")).not.toContain("were not accepted");
    expectNothingSecret(lines);
  });

  it("tells an empty balance (403 insufficient-credits) from a forbidden token", async () => {
    const credits = stubFetch(async () =>
      json(403, { type: "https://developer.bulksms.com/json/v1/errors#insufficient-credits", title: "Insufficient Credits", status: 403 })
    );
    const forbidden = stubFetch(async () =>
      json(403, { type: "https://developer.bulksms.com/json/v1/errors#authorisation-failed", title: "Forbidden", status: 403 })
    );
    const { log } = captureLog();
    expect((await failureOf(bulksmsTransport({ tokenId: TOKEN_ID, tokenSecret: TOKEN_SECRET, fetch: credits.fetch, log }).send(PHONE, TEXT))).failure).toBe("credits");
    expect((await failureOf(bulksmsTransport({ tokenId: TOKEN_ID, tokenSecret: TOKEN_SECRET, fetch: forbidden.fetch, log }).send(PHONE, TEXT))).failure).toBe("auth");
  });

  it("gives up after the timeout, sends no second request, and says so without the code", async () => {
    // Never answers; rejects only when the transport aborts, as a real fetch does.
    const { fetch, calls } = stubFetch(
      (init) =>
        new Promise<Response>((_, reject) => {
          init.signal?.addEventListener("abort", () => reject(new DOMException("This operation was aborted", "AbortError")));
        })
    );
    const { log, lines } = captureLog();
    const started = Date.now();
    const error = await failureOf(
      bulksmsTransport({ tokenId: TOKEN_ID, tokenSecret: TOKEN_SECRET, fetch, log, timeoutMs: 30 }).send(PHONE, TEXT)
    );
    expect(error.failure).toBe("timeout");
    expect(Date.now() - started).toBeLessThan(2_000);
    expect(calls).toHaveLength(1);
    expectNothingSecret(lines);
  });

  it("refuses a malformed number before any request is made", async () => {
    const { fetch, calls } = stubFetch(async () => json(201, ACCEPTED));
    const { log, lines } = captureLog();
    const sms = bulksmsTransport({ tokenId: TOKEN_ID, tokenSecret: TOKEN_SECRET, fetch, log });
    for (const bad of ["0821234567", "+447700900000", "+2782123456", "27821234567", "+27821234567; DROP", ""]) {
      expect((await failureOf(sms.send(bad, TEXT))).failure).toBe("rejected");
    }
    expect(calls).toHaveLength(0);
    expectNothingSecret(lines);
  });

  it("refuses a text longer than one SMS, or outside plain characters, before any request", async () => {
    const { fetch, calls } = stubFetch(async () => json(201, ACCEPTED));
    const { log } = captureLog();
    const sms = bulksmsTransport({ tokenId: TOKEN_ID, tokenSecret: TOKEN_SECRET, fetch, log });
    expect((await failureOf(sms.send(PHONE, "x".repeat(161)))).failure).toBe("rejected");
    expect((await failureOf(sms.send(PHONE, "Your code is `123456`"))).failure).toBe("rejected");
    expect((await failureOf(sms.send(PHONE, "Kasi Move — 123456"))).failure).toBe("rejected");
    expect(calls).toHaveLength(0);
  });

  it("maps BulkSMS's own refusal of a number (400) to rejected, and busy or down (429, 5xx) to unavailable", async () => {
    const cases: Array<[number, string]> = [
      [400, "rejected"],
      [429, "unavailable"],
      [500, "unavailable"],
      [503, "unavailable"],
    ];
    for (const [status, failure] of cases) {
      const { fetch } = stubFetch(async () =>
        json(status, { type: "https://developer.bulksms.com/json/v1/errors/#bad-request", title: "x", status, detail: `body was ${TEXT}` })
      );
      const { log, lines } = captureLog();
      const error = await failureOf(bulksmsTransport({ tokenId: TOKEN_ID, tokenSecret: TOKEN_SECRET, fetch, log }).send(PHONE, TEXT));
      expect([status, error.failure]).toEqual([status, failure]);
      expectNothingSecret(lines);
    }
  });

  it("treats a network failure as unavailable and does not log the error, which can carry the request", async () => {
    const { fetch } = stubFetch(async () => {
      throw new TypeError(`fetch failed for ${TOKEN_SECRET}`);
    });
    const { log, lines } = captureLog();
    expect((await failureOf(bulksmsTransport({ tokenId: TOKEN_ID, tokenSecret: TOKEN_SECRET, fetch, log }).send(PHONE, TEXT))).failure).toBe(
      "unavailable"
    );
    expectNothingSecret(lines);
  });

  it("accepts a 201 whose body it cannot read: the message was taken, so it is not sent twice", async () => {
    const { fetch } = stubFetch(async () => new Response("not json", { status: 201 }));
    const { log } = captureLog();
    await expect(bulksmsTransport({ tokenId: TOKEN_ID, tokenSecret: TOKEN_SECRET, fetch, log }).send(PHONE, TEXT)).resolves.toBeUndefined();
  });

  it("needs both a token id and a secret", () => {
    expect(() => bulksmsTransport({ tokenId: "", tokenSecret: TOKEN_SECRET })).toThrow(/token id and a token secret/);
    expect(() => bulksmsTransport({ tokenId: TOKEN_ID, tokenSecret: "  " })).toThrow(/token id and a token secret/);
  });

  it("falls back to the global fetch, which the test setup stubs so nothing reaches the network", async () => {
    const spy = jest.spyOn(globalThis, "fetch").mockResolvedValue(json(201, ACCEPTED));
    const { log } = captureLog();
    await bulksmsTransport({ tokenId: TOKEN_ID, tokenSecret: TOKEN_SECRET, log }).send(PHONE, TEXT);
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });
});
