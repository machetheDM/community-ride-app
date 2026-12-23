/**
 * @ride/push-service — push notifications over two transports.
 *
 * SERVER ONLY: it signs FCM calls with the server's Application Default
 * Credentials and must never be imported from a mobile or browser bundle. It
 * holds no key (threat model PU-2).
 *
 * The apps register through Expo's push service, which relays to FCM on Android and
 * APNs on iOS — so FCM was always in the path, just not directly. Talking to FCM
 * ourselves requires `google-services.json` and a development build, which would end
 * Expo Go testing. Both transports therefore live here and the *token* decides which
 * is used: Expo Go keeps working today, and the FCM path is real code that takes
 * over the moment a dev build starts issuing native tokens.
 *
 * Shared by the API and the merchant portal. They previously kept separate copies,
 * and the portal's copy dropped any token not starting with `ExponentPushToken[` —
 * so once FCM tokens existed, merchant-triggered order notifications would have
 * silently gone nowhere while still reporting success.
 *
 * Nothing here throws. A push is a courtesy on top of an operation that already
 * succeeded; a ride is still accepted whether or not the notification lands.
 */

export type PushProvider = "expo" | "fcm";

export interface PushMessage {
  to: string;
  title: string;
  body: string;
  data?: Record<string, unknown>;
  sound?: "default" | null;
  badge?: number;
}

export interface PushLogger {
  info: (message: string, meta?: Record<string, unknown>) => void;
  warn: (message: string, meta?: Record<string, unknown>) => void;
  error: (message: string, meta?: Record<string, unknown>) => void;
}

const consoleLogger: PushLogger = {
  info: (m, meta) => console.log(m, meta ?? ""),
  warn: (m, meta) => console.warn(m, meta ?? ""),
  error: (m, meta) => console.error(m, meta ?? ""),
};

export interface PushOptions {
  logger?: PushLogger;
  fetchImpl?: typeof fetch;
}

const EXPO_PUSH_ENDPOINT = "https://exp.host/--/api/v2/push/send";

/**
 * Classifies a token by shape.
 *
 * Derived from the token rather than from a stored `pushProvider` column, so a
 * device migrating from Expo Go to a dev build is routed correctly on its very next
 * push instead of waiting for a backfill.
 */
export function detectProvider(token: string): PushProvider {
  return /^Expo(nent)?PushToken\[/.test(token) ? "expo" : "fcm";
}

// ─── Expo transport ───────────────────────────────────────────

async function sendViaExpo(
  messages: PushMessage[],
  log: PushLogger,
  doFetch: typeof fetch
): Promise<number> {
  if (!messages.length) return 0;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "application/json",
  };

  // Required only for projects with Expo's enhanced push security enabled.
  if (process.env.EXPO_PUSH_ACCESS_TOKEN) {
    headers.Authorization = `Bearer ${process.env.EXPO_PUSH_ACCESS_TOKEN}`;
  }

  const res = await doFetch(EXPO_PUSH_ENDPOINT, {
    method: "POST",
    headers,
    body: JSON.stringify(messages.map((m) => ({ ...m, sound: m.sound ?? "default" }))),
  });

  if (!res.ok) {
    log.warn("[push] Expo rejected the request", { status: res.status });
    return 0;
  }

  return messages.length;
}

// ─── FCM transport ────────────────────────────────────────────

type FirebaseMessaging = {
  sendEachForMulticast: (msg: {
    tokens: string[];
    notification: { title: string; body: string };
    data?: Record<string, string>;
  }) => Promise<{ successCount: number }>;
};

/**
 * The four Firebase Admin functions this module calls, so a test can hand in
 * stand-ins and see exactly how the client is built without reaching Google.
 * `cert` is deliberately absent: nothing here can build a credential from a key.
 */
export interface FirebaseAdmin {
  applicationDefault: () => unknown;
  getApps: () => unknown[];
  initializeApp: (options: { credential: unknown; projectId: string }) => unknown;
  getMessaging: (app: unknown) => FirebaseMessaging;
}

async function loadFirebaseAdmin(): Promise<FirebaseAdmin> {
  // The modular entry points. firebase-admin 14 removed the namespaced API
  // (`admin.apps`, `admin.credential`, `admin.messaging()`); importing only the
  // app and messaging modules keeps the rest of the SDK out of the server bundle.
  const [app, messaging] = await Promise.all([
    import("firebase-admin/app"),
    import("firebase-admin/messaging"),
  ]);
  return {
    applicationDefault: () => app.applicationDefault(),
    getApps: () => app.getApps(),
    initializeApp: (options) =>
      app.initializeApp(options as Parameters<typeof app.initializeApp>[0]),
    getMessaging: (instance) =>
      messaging.getMessaging(instance as Parameters<typeof messaging.getMessaging>[0]) as unknown as FirebaseMessaging,
  };
}

export type FcmConfig =
  | { enabled: true; projectId: string }
  | { enabled: false; level: "info" | "error"; reason: string };

/**
 * Whether the FCM transport is on, and for which Firebase project.
 *
 * Credentials are never configured here (threat model PU-2). The transport signs
 * its calls with Application Default Credentials: on Cloud Run, the service's own
 * runtime account through the metadata server, a token that lives an hour and is
 * never written anywhere; on a laptop, whatever `gcloud auth application-default
 * login` stored. Until December 2026 it read a downloaded service-account key from
 * `FIREBASE_SERVICE_ACCOUNT_JSON`, a credential that never expired.
 *
 * Off unless `FCM_ENABLED=true`, so a laptop without gcloud credentials stays
 * quiet and Expo carries every push. The project is `FCM_PROJECT_ID`, or the
 * deployment's `GOOGLE_CLOUD_PROJECT`; named explicitly rather than discovered,
 * so a wrong guess cannot send through someone else's project.
 */
export function fcmConfig(env: NodeJS.ProcessEnv = process.env): FcmConfig {
  if (env.FCM_ENABLED !== "true") {
    return { enabled: false, level: "info", reason: "FCM_ENABLED is not true" };
  }
  const projectId = (env.FCM_PROJECT_ID || env.GOOGLE_CLOUD_PROJECT || "").trim();
  if (!projectId) {
    return {
      enabled: false,
      level: "error",
      reason: "FCM_ENABLED is true but neither FCM_PROJECT_ID nor GOOGLE_CLOUD_PROJECT is set",
    };
  }
  return { enabled: true, projectId };
}

let messagingPromise: Promise<FirebaseMessaging | null> | null = null;
let firebaseLoader: () => Promise<FirebaseAdmin> = loadFirebaseAdmin;

/**
 * Initialises Firebase Admin lazily, and at most once.
 *
 * Lazy because push is not on the critical path for rides, orders or auth: a
 * missing project or credential must not stop the app booting, and `next build`
 * runs without runtime settings. Building the client reads no credential at all;
 * Application Default Credentials fetch a token on the first send.
 *
 * The import is dynamic so `firebase-admin` never enters the bundle of a
 * deployment that does not use it.
 */
async function getMessaging(log: PushLogger): Promise<FirebaseMessaging | null> {
  if (messagingPromise) return messagingPromise;

  messagingPromise = (async () => {
    // A key left behind after PU-2 is a live credential with no use: say so, and
    // never read it.
    if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
      log.warn(
        "[push] FIREBASE_SERVICE_ACCOUNT_JSON is set and ignored: FCM uses Application Default Credentials. Delete the variable, and the key in Google Cloud."
      );
    }

    const config = fcmConfig();
    if (!config.enabled) {
      // nosemgrep: unsafe-dynamic-method -- the level is one of two words fcmConfig writes, never input
      log[config.level](`[push] ${config.reason}; FCM transport disabled`);
      return null;
    }

    try {
      const admin = await firebaseLoader();
      const app =
        admin.getApps()[0] ??
        admin.initializeApp({ credential: admin.applicationDefault(), projectId: config.projectId });

      log.info("[push] Firebase Admin initialised with Application Default Credentials", {
        projectId: config.projectId,
      });
      return admin.getMessaging(app);
    } catch (error) {
      log.error("[push] Firebase Admin failed to initialise; FCM transport disabled", {
        error: error instanceof Error ? error.message : String(error),
      });
      return null;
    }
  })();

  return messagingPromise;
}

/** FCM data payloads must be flat string maps; anything else is rejected upstream. */
function stringifyData(data?: Record<string, unknown>): Record<string, string> | undefined {
  if (!data) return undefined;
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(data)) {
    if (value === null || value === undefined) continue;
    out[key] = typeof value === "string" ? value : JSON.stringify(value);
  }
  return out;
}

async function sendViaFcm(messages: PushMessage[], log: PushLogger): Promise<number> {
  if (!messages.length) return 0;

  const messaging = await getMessaging(log);
  if (!messaging) return 0;

  // Grouped by content so a fan-out to many drivers is one multicast, not N sends.
  const groups = new Map<string, { message: PushMessage; tokens: string[] }>();
  for (const message of messages) {
    const key = `${message.title}\u0000${message.body}\u0000${JSON.stringify(message.data ?? {})}`;
    const existing = groups.get(key);
    if (existing) existing.tokens.push(message.to);
    else groups.set(key, { message, tokens: [message.to] });
  }

  let sent = 0;
  for (const { message, tokens } of groups.values()) {
    const result = await messaging.sendEachForMulticast({
      tokens,
      notification: { title: message.title, body: message.body },
      data: stringifyData(message.data),
    });
    sent += result.successCount;
  }
  return sent;
}

// ─── Public API ───────────────────────────────────────────────

/** Sends a batch, routing each message to the transport its token belongs to. */
export async function sendPushNotification(
  messages: PushMessage[],
  options: PushOptions = {}
): Promise<number> {
  const log = options.logger ?? consoleLogger;
  const doFetch = options.fetchImpl ?? fetch;

  const valid = messages.filter((m) => typeof m.to === "string" && m.to.length > 0);
  if (!valid.length) return 0;

  const expo: PushMessage[] = [];
  const fcm: PushMessage[] = [];
  for (const message of valid) {
    (detectProvider(message.to) === "expo" ? expo : fcm).push(message);
  }

  // Settled, not all: one transport failing must not suppress the other.
  const results = await Promise.allSettled([
    sendViaExpo(expo, log, doFetch),
    sendViaFcm(fcm, log),
  ]);

  let sent = 0;
  for (const result of results) {
    if (result.status === "fulfilled") sent += result.value;
    else {
      log.warn("[push] transport failed", {
        error: result.reason instanceof Error ? result.reason.message : String(result.reason),
      });
    }
  }
  return sent;
}

/** Sends to a single token. A null or empty token is a no-op, not an error. */
export async function sendPushToUser(
  pushToken: string | null | undefined,
  title: string,
  body: string,
  data?: Record<string, unknown>,
  options: PushOptions = {}
): Promise<number> {
  if (!pushToken) return 0;
  return sendPushNotification([{ to: pushToken, title, body, data }], options);
}

/** Fans one notification out to many recipients — e.g. every online driver. */
export async function sendPushToMany(
  pushTokens: Array<string | null | undefined>,
  title: string,
  body: string,
  data?: Record<string, unknown>,
  options: PushOptions = {}
): Promise<number> {
  const tokens = pushTokens.filter((t): t is string => Boolean(t));
  if (!tokens.length) return 0;
  return sendPushNotification(
    tokens.map((to) => ({ to, title, body, data })),
    options
  );
}

/**
 * Test-only hook: drops the memoised Firebase Admin instance, and swaps the
 * module loader for a stand-in (or back to the real one when called without).
 */
export function __resetMessaging(loader?: () => Promise<FirebaseAdmin>): void {
  messagingPromise = null;
  firebaseLoader = loader ?? loadFirebaseAdmin;
}
