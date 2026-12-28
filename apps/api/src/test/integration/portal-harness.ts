import { expect, jest } from "@jest/globals";
import { randomInt } from "node:crypto";
import { base32Decode, totpAt, totpStep } from "@ride/db/totp";
import { portalClient } from "./errand-helpers";
import { createUser, prisma } from "./helpers";

/**
 * The portal's real server actions, run as `ride_portal` with a cookie jar in place of the
 * browser's. Shared by the suites that sign in to the portal.
 */

export const portalPrisma = portalClient();
export const cookieJar = new Map<string, string>();

export interface State {
  step: "phone" | "code" | "second-step" | "set-up" | "recovery-codes";
  phone?: string;
  error?: string;
  notice?: string;
  setUp?: { key: string; link: string; qrPath: string; size: number };
  recoveryCodes?: string[];
}
type SignIn = (prev: State, form: FormData) => Promise<State>;
let signIn: SignIn;

export async function loadPortal(): Promise<void> {
  jest.doMock("next/headers", () => ({
    headers: async () => new Headers(),
    cookies: async () => ({
      get: (name: string) => (cookieJar.has(name) ? { value: cookieJar.get(name) } : undefined),
      set: (name: string, value: string) => void (value === "" ? cookieJar.delete(name) : cookieJar.set(name, value)),
    }),
  }));
  jest.doMock("next/navigation", () => ({
    redirect: (to: string) => {
      throw new Error(`redirect:${to}`);
    },
    notFound: () => {
      throw new Error("not found");
    },
  }));
  jest.doMock("next/cache", () => ({ revalidatePath: () => undefined }));
  jest.doMock("../../../../merchant-portal/src/lib/prisma", () => ({ prisma: portalPrisma }));
  jest.doMock("../../../../merchant-portal/src/lib/notifications", () => ({ sendPushToMany: async () => 0, sendPushToUser: async () => 0 }));
  signIn = (await import("../../../../merchant-portal/src/lib/actions")).signIn as SignIn;
}

export const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};

/** One press of a button on the sign-in form. */
export const press = (intent: string, fields: Record<string, string> = {}) => signIn({ step: "phone" }, form({ intent, ...fields }));
export const enter = (phone: string, code: string) => press("verify", { phone, code });

/** Presses "send a code" and reads the text the development console transport prints. */
export async function codeFromPortal(phone: string): Promise<string> {
  const env = process.env as Record<string, string | undefined>;
  const info = jest.spyOn(console, "info").mockImplementation(() => undefined);
  const before = env.NODE_ENV;
  env.NODE_ENV = "development";
  try {
    expect(await press("send", { phone })).toMatchObject({ step: "code", phone });
    const line = info.mock.calls.map((c) => String(c[0])).find((l) => l.startsWith("[sms:console]"));
    const code = line?.match(/code is (\d{6})/)?.[1];
    if (!code) throw new Error("no code was sent");
    return code;
  } finally {
    env.NODE_ENV = before;
    info.mockRestore();
  }
}

/** Sign-in takes South African mobiles only, which the shared `fakePhone` is not. No text is sent. */
export const withMobile = (id: string) =>
  prisma.user.update({
    where: { id },
    data: { phone: `+2782${String(randomInt(0, 10_000_000)).padStart(7, "0")}` },
    select: { id: true, phone: true },
  });
export async function person(role: "CUSTOMER" | "ADMIN") {
  return withMobile((await createUser(role)).userId);
}

/** What the app would show: the secret as the set-up screen gives it, `steps` codes from now. */
export function appCode(key: string, steps = 0): string {
  const secret = key.replace(/ /g, "");
  if (base32Decode(secret).length !== 20) throw new Error("not a secret");
  return totpAt(secret, totpStep(Date.now()) + steps);
}

/** An admin who has set up their app from the sign-in page, and is signed out again. */
export async function adminWithApp() {
  const admin = await person("ADMIN");
  const shown = await enter(admin.phone, await codeFromPortal(admin.phone));
  const key = shown.setUp?.key;
  if (!key) throw new Error("no set-up was offered");
  const { recoveryCodes } = await press("set-up", { code: appCode(key, -1) });
  if (!recoveryCodes) throw new Error("the app was not set up");
  cookieJar.clear();
  return { ...admin, key, recoveryCodes };
}

export async function closePortal(): Promise<void> {
  await portalPrisma.$disconnect();
  await prisma.$disconnect();
}
