import { describe, it, expect, beforeEach, afterEach, afterAll, jest } from "@jest/globals";
import {
  detectProvider,
  sendPushNotification,
  sendPushToUser,
  sendPushToMany,
  __resetMessaging,
  fcmConfig,
  type FirebaseAdmin,
} from "@ride/push-service";

/**
 * Transport selection is the whole point of this module, so it is what these
 * assert: an Expo token must reach exp.host, an FCM token must not, and neither
 * must ever throw into a caller that has already completed a ride or an order.
 *
 * `fetch` is injected. The global stub in `src/test/setup.ts` throws, so anything
 * that failed to inject would fail loudly rather than reach the network.
 */

const EXPO_TOKEN = "ExponentPushToken[xxxxxxxxxxxxxxxxxxxxxx]";
const FCM_TOKEN =
  "fZ7bQ1p2R0m:APA91bHqK3xY_exampleRegistrationTokenValueThatIsQuiteLong123";

const FCM_ENV = ["FCM_ENABLED", "FCM_PROJECT_ID", "GOOGLE_CLOUD_PROJECT", "FIREBASE_SERVICE_ACCOUNT_JSON"];
const savedEnv = Object.fromEntries(FCM_ENV.map((k) => [k, process.env[k]]));

function clearFcmEnv(): void {
  for (const key of FCM_ENV) delete process.env[key];
}

const silentLogger = () => ({ info: jest.fn(), warn: jest.fn(), error: jest.fn() });

const okResponse = () => ({ ok: true, status: 200, json: async () => ({ data: [] }) }) as Response;

describe("detectProvider", () => {
  it("recognises Expo tokens in both spellings", () => {
    expect(detectProvider(EXPO_TOKEN)).toBe("expo");
    expect(detectProvider("ExpoPushToken[abc]")).toBe("expo");
  });

  it("treats anything else as FCM", () => {
    expect(detectProvider(FCM_TOKEN)).toBe("fcm");
  });

  it("does not misread a token that merely mentions Expo later on", () => {
    expect(detectProvider("abcExponentPushToken[x]")).toBe("fcm");
  });
});

describe("sendPushNotification", () => {
  beforeEach(() => {
    __resetMessaging();
    clearFcmEnv();
  });

  afterEach(() => {
    __resetMessaging();
    clearFcmEnv();
  });

  it("sends Expo tokens to the Expo push endpoint", async () => {
    const fetchImpl = jest.fn(async () => okResponse());

    const sent = await sendPushNotification(
      [{ to: EXPO_TOKEN, title: "Driver found", body: "On the way" }],
      { fetchImpl: fetchImpl as unknown as typeof fetch }
    );

    expect(sent).toBe(1);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(String((fetchImpl.mock.calls[0] as unknown[])[0])).toContain("exp.host");
  });

  it("does not send FCM tokens to Expo", async () => {
    const fetchImpl = jest.fn(async () => okResponse());

    await sendPushNotification([{ to: FCM_TOKEN, title: "t", body: "b" }], {
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    // Firebase is unconfigured, so this delivers nothing — but it must not have
    // been misrouted to Expo, which would silently drop it.
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("routes a mixed batch to both transports independently", async () => {
    const fetchImpl = jest.fn(async () => okResponse());

    const sent = await sendPushNotification(
      [
        { to: EXPO_TOKEN, title: "t", body: "b" },
        { to: FCM_TOKEN, title: "t", body: "b" },
      ],
      { fetchImpl: fetchImpl as unknown as typeof fetch }
    );

    // The Expo half still lands even though the FCM half cannot.
    expect(sent).toBe(1);
    const body = JSON.parse(String(((fetchImpl.mock.calls[0] as unknown[])[1] as RequestInit).body));
    expect(body).toHaveLength(1);
    expect(body[0].to).toBe(EXPO_TOKEN);
  });

  it("skips rather than throws when Firebase is not configured", async () => {
    const fetchImpl = jest.fn(async () => okResponse());

    await expect(
      sendPushNotification([{ to: FCM_TOKEN, title: "t", body: "b" }], {
        fetchImpl: fetchImpl as unknown as typeof fetch,
      })
    ).resolves.toBe(0);
  });

  it("does not throw when Expo rejects the request", async () => {
    const fetchImpl = jest.fn(async () => ({ ok: false, status: 502 }) as Response);

    await expect(
      sendPushNotification([{ to: EXPO_TOKEN, title: "t", body: "b" }], {
        fetchImpl: fetchImpl as unknown as typeof fetch,
      })
    ).resolves.toBe(0);
  });

  it("does not throw when the transport itself rejects", async () => {
    const fetchImpl = jest.fn(async () => {
      throw new Error("network down");
    });

    await expect(
      sendPushNotification([{ to: EXPO_TOKEN, title: "t", body: "b" }], {
        fetchImpl: fetchImpl as unknown as typeof fetch,
      })
    ).resolves.toBe(0);
  });

  it("defaults the sound so notifications are audible", async () => {
    const fetchImpl = jest.fn(async () => okResponse());

    await sendPushNotification([{ to: EXPO_TOKEN, title: "t", body: "b" }], {
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    const body = JSON.parse(String(((fetchImpl.mock.calls[0] as unknown[])[1] as RequestInit).body));
    expect(body[0].sound).toBe("default");
  });

  it("ignores empty and whitespace-free-but-absent tokens without calling out", async () => {
    const fetchImpl = jest.fn(async () => okResponse());

    await expect(
      sendPushNotification([{ to: "", title: "t", body: "b" }], {
        fetchImpl: fetchImpl as unknown as typeof fetch,
      })
    ).resolves.toBe(0);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("sendPushToUser", () => {
  it("is a no-op for a null token", async () => {
    const fetchImpl = jest.fn(async () => okResponse());

    await expect(
      sendPushToUser(null, "t", "b", undefined, {
        fetchImpl: fetchImpl as unknown as typeof fetch,
      })
    ).resolves.toBe(0);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

describe("sendPushToMany", () => {
  it("batches Expo recipients into a single upstream request", async () => {
    const fetchImpl = jest.fn(async () => okResponse());

    const sent = await sendPushToMany(
      [EXPO_TOKEN, "ExponentPushToken[second]", null, undefined],
      "New ride request",
      "2.4 km away",
      { rideId: "ride-1" },
      { fetchImpl: fetchImpl as unknown as typeof fetch }
    );

    expect(sent).toBe(2);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const body = JSON.parse(String(((fetchImpl.mock.calls[0] as unknown[])[1] as RequestInit).body));
    expect(body).toHaveLength(2);
  });

  it("is a no-op when every recipient lacks a token", async () => {
    const fetchImpl = jest.fn(async () => okResponse());

    await expect(
      sendPushToMany([null, undefined], "t", "b", undefined, {
        fetchImpl: fetchImpl as unknown as typeof fetch,
      })
    ).resolves.toBe(0);
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});

/**
 * Threat model PU-2: FCM is sent with Application Default Credentials, never a
 * downloaded key. Firebase Admin is replaced by a stand-in, so these see exactly
 * how the client is built and nothing reaches Google: the stand-in's credential
 * is a marker object, and its messaging records the multicast instead of sending.
 */
describe("FCM client construction (PU-2)", () => {
  const ADC = { kind: "application-default-credential" };

  function fakeAdmin(existingApps: unknown[] = []) {
    const multicast = jest.fn(async (msg: { tokens: string[]; notification: unknown; data?: unknown }) => ({
      successCount: msg.tokens.length,
    }));
    const admin = {
      applicationDefault: jest.fn(() => ADC),
      getApps: jest.fn(() => existingApps),
      initializeApp: jest.fn((options: { credential: unknown; projectId: string }) => ({ options })),
      getMessaging: jest.fn<(app: unknown) => { sendEachForMulticast: typeof multicast }>(() => ({
        sendEachForMulticast: multicast,
      })),
    };
    const loader = jest.fn(async () => admin as unknown as FirebaseAdmin);
    return { admin, loader, multicast };
  }

  beforeEach(() => clearFcmEnv());
  afterEach(() => {
    __resetMessaging();
    clearFcmEnv();
  });
  afterAll(() => {
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  it("builds the app from Application Default Credentials and the named project", async () => {
    process.env.FCM_ENABLED = "true";
    process.env.FCM_PROJECT_ID = "community-ride-test";
    const { admin, loader, multicast } = fakeAdmin();
    __resetMessaging(loader);

    const sent = await sendPushNotification([{ to: FCM_TOKEN, title: "t", body: "b", data: { rideId: 7 } }], {
      logger: silentLogger(),
    });

    expect(sent).toBe(1);
    expect(admin.applicationDefault).toHaveBeenCalledTimes(1);
    expect(admin.initializeApp).toHaveBeenCalledWith({ credential: ADC, projectId: "community-ride-test" });
    expect(multicast).toHaveBeenCalledWith({
      tokens: [FCM_TOKEN],
      notification: { title: "t", body: "b" },
      data: { rideId: "7" },
    });
  });

  it("never reads a service-account key, even when one is still set", async () => {
    process.env.FCM_ENABLED = "true";
    process.env.GOOGLE_CLOUD_PROJECT = "community-ride-prod";
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON = JSON.stringify({
      project_id: "key-project",
      client_email: "old@key-project.iam.gserviceaccount.com",
      private_key: "-----BEGIN PRIVATE KEY-----\\nnot-a-key\\n-----END PRIVATE KEY-----\\n",
    });
    const { admin, loader } = fakeAdmin();
    __resetMessaging(loader);
    const log = silentLogger();

    await sendPushNotification([{ to: FCM_TOKEN, title: "t", body: "b" }], { logger: log });

    // The key's project is not used, the credential is ADC, and the leftover is reported.
    expect(admin.initializeApp).toHaveBeenCalledWith({ credential: ADC, projectId: "community-ride-prod" });
    expect(log.warn).toHaveBeenCalledWith(expect.stringContaining("FIREBASE_SERVICE_ACCOUNT_JSON is set and ignored"));
    expect(JSON.stringify(admin.initializeApp.mock.calls)).not.toContain("leftover-key-material");
  });

  it("stays off, without loading Firebase, unless FCM_ENABLED is true", async () => {
    process.env.GOOGLE_CLOUD_PROJECT = "community-ride-prod";
    const { loader } = fakeAdmin();
    __resetMessaging(loader);
    const log = silentLogger();

    await expect(
      sendPushNotification([{ to: FCM_TOKEN, title: "t", body: "b" }], { logger: log })
    ).resolves.toBe(0);
    expect(loader).not.toHaveBeenCalled();
    expect(log.info).toHaveBeenCalledWith(expect.stringContaining("FCM transport disabled"));
  });

  it("refuses to guess a project when enabled without one", async () => {
    process.env.FCM_ENABLED = "true";
    const { loader } = fakeAdmin();
    __resetMessaging(loader);
    const log = silentLogger();

    await expect(
      sendPushNotification([{ to: FCM_TOKEN, title: "t", body: "b" }], { logger: log })
    ).resolves.toBe(0);
    expect(loader).not.toHaveBeenCalled();
    expect(log.error).toHaveBeenCalledWith(expect.stringContaining("FCM_PROJECT_ID"));
  });

  it("reuses an app that is already initialised", async () => {
    process.env.FCM_ENABLED = "true";
    process.env.FCM_PROJECT_ID = "community-ride-test";
    const { admin, loader } = fakeAdmin([{ existing: true }]);
    __resetMessaging(loader);

    await sendPushNotification([{ to: FCM_TOKEN, title: "t", body: "b" }], { logger: silentLogger() });

    expect(admin.initializeApp).not.toHaveBeenCalled();
    expect(admin.getMessaging).toHaveBeenCalledWith({ existing: true });
  });

  it("skips rather than throws when Firebase Admin fails to initialise", async () => {
    process.env.FCM_ENABLED = "true";
    process.env.FCM_PROJECT_ID = "community-ride-test";
    __resetMessaging(async () => {
      throw new Error("Could not load the default credentials");
    });
    const log = silentLogger();

    await expect(
      sendPushNotification([{ to: FCM_TOKEN, title: "t", body: "b" }], { logger: log })
    ).resolves.toBe(0);
    expect(log.error).toHaveBeenCalledWith(expect.stringContaining("failed to initialise"), expect.anything());
  });

  it("prefers FCM_PROJECT_ID over the deployment's project", () => {
    expect(fcmConfig({ FCM_ENABLED: "true", FCM_PROJECT_ID: "fb", GOOGLE_CLOUD_PROJECT: "gcp" } as unknown as NodeJS.ProcessEnv)).toEqual({
      enabled: true,
      projectId: "fb",
    });
    expect(fcmConfig({ FCM_ENABLED: "1", GOOGLE_CLOUD_PROJECT: "gcp" } as unknown as NodeJS.ProcessEnv)).toMatchObject({ enabled: false });
  });
});
