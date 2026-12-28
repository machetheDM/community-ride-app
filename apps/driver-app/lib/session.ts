import * as SecureStore from "expo-secure-store";
import { API_URL } from "@/constants/api";

/**
 * The signed-in session: a 15-minute access token, the refresh token that renews
 * it, and the user (ADR 0010, threat model AU-4).
 *
 * Kept outside React so every request, from a screen, a hook or the Maps client,
 * reads the same current token and shares one refresh. All three values live in
 * `expo-secure-store` (the Keychain on iOS, the Keystore on Android; AU-8).
 *
 * The rules:
 * - **Refresh on a 401, once.** `authFetch` sends the current access token; on a
 *   401 it exchanges the refresh token and retries the request one time.
 * - **One exchange at a time.** The server treats a refresh token presented twice
 *   as stolen and revokes the whole sign-in, so two screens that both get a 401
 *   must share one exchange, not race two.
 * - **Sign out only when the server refuses.** A 401 or 403 from the refresh route
 *   means the session is over (signed out elsewhere, reused, suspended), so it is
 *   cleared and the app returns to the sign-in screen. No signal, a 429 or a 5xx
 *   leave the session alone: a driver on one bar of signal must not be signed
 *   out mid-trip.
 */

export interface AuthUser {
  id: string;
  name: string;
  phone: string;
  role: string;
  /** The profile photo's version, or null without one: never an address (`lib/profile-photo.ts`). */
  avatar: string | null;
}

export interface Session {
  token: string;
  refreshToken: string;
  user: AuthUser;
}

const KEYS = {
  token: "driver_auth_token",
  refreshToken: "driver_auth_refresh_token",
  user: "driver_auth_user",
} as const;

type Listener = (session: Session | null) => void;

let current: Session | null = null;
let exchanging: Promise<RefreshOutcome> | null = null;
const listeners = new Set<Listener>();

/** AuthContext listens here, so a refresh or a refused one reaches the screens. */
export function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function publish(): void {
  for (const listener of listeners) listener(current);
}

async function store(session: Session): Promise<void> {
  // The refresh token first: once the server has rotated, the old one is dead,
  // and the new one is the only way back in without an SMS.
  await SecureStore.setItemAsync(KEYS.refreshToken, session.refreshToken);
  await SecureStore.setItemAsync(KEYS.token, session.token);
  await SecureStore.setItemAsync(KEYS.user, JSON.stringify(session.user));
}

async function forget(): Promise<void> {
  await SecureStore.deleteItemAsync(KEYS.refreshToken);
  await SecureStore.deleteItemAsync(KEYS.token);
  await SecureStore.deleteItemAsync(KEYS.user);
}

/**
 * Reads the stored session at start-up. An install from before ADR 0010 holds a
 * 30-day access token and no refresh token; the server refuses that token now,
 * so it is deleted and the user signs in once more.
 */
export async function loadSession(): Promise<Session | null> {
  const token = await SecureStore.getItemAsync(KEYS.token);
  const refreshToken = await SecureStore.getItemAsync(KEYS.refreshToken);
  const user = await SecureStore.getItemAsync(KEYS.user);
  if (!token || !refreshToken || !user) {
    if (token || refreshToken || user) await forget();
    current = null;
    return null;
  }
  try {
    current = { token, refreshToken, user: JSON.parse(user) as AuthUser };
  } catch {
    await forget();
    current = null;
  }
  return current;
}

export async function startSession(session: Session): Promise<void> {
  await store(session);
  current = session;
  publish();
}

/** Changes what this phone holds about the person, such as the photo they just chose; never a token. */
export async function updateSessionUser(partial: Partial<Pick<AuthUser, "avatar">>): Promise<void> {
  if (!current) return;
  current = { ...current, user: { ...current.user, ...partial } };
  publish();
  await SecureStore.setItemAsync(KEYS.user, JSON.stringify(current.user));
}

/** Ends the session on this phone only, without telling the server. */
async function drop(): Promise<void> {
  current = null;
  publish();
  await forget();
}

/**
 * Sign out on this phone. Local first, so it works with no signal; then the
 * server is asked to revoke this sign-in's refresh tokens. If that request fails
 * the tokens are already gone from the phone, and the server's copy expires
 * unused after 30 days.
 */
export async function endSession(): Promise<void> {
  const presented = current?.refreshToken;
  await drop();
  if (!presented) return;
  try {
    await fetch(`${API_URL}/api/auth/logout`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken: presented }),
    });
  } catch {
    // Offline: nothing more to do on this phone.
  }
}

/**
 * Sign out on every phone and browser. Needs the server, because only it can
 * reach the other devices, so it reports whether that worked and stays signed
 * in when it did not.
 */
export async function endSessionEverywhere(): Promise<boolean> {
  try {
    const res = await authFetch(`${API_URL}/api/auth/logout-all`, { method: "POST" });
    if (!res.ok) return false;
  } catch {
    return false;
  }
  await drop();
  return true;
}

const termsListeners = new Set<() => void>();

/** Called when the server refuses a request because the terms are not accepted yet (ADR 0021). */
export function onTermsRequired(listener: () => void): () => void {
  termsListeners.add(listener);
  return () => {
    termsListeners.delete(listener);
  };
}

/** Every signed-in request passes here, so no screen has to know about the terms. */
async function watchTerms(res: Response): Promise<Response> {
  if (res.status === 403) {
    const body = (await res.clone().json().catch(() => null)) as { code?: string } | null;
    if (body?.code === "TERMS_REQUIRED") for (const listener of termsListeners) listener();
  }
  return res;
}

export type RefreshOutcome = "refreshed" | "refused" | "unavailable";

async function exchange(presented: string): Promise<RefreshOutcome> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken: presented }),
    });
  } catch {
    return "unavailable";
  }

  // Signed out or signed in again while the exchange was in flight: its answer
  // belongs to a session that no longer exists.
  if (current?.refreshToken !== presented) return current ? "refreshed" : "refused";

  if (res.status === 401 || res.status === 403) {
    await drop();
    return "refused";
  }
  if (!res.ok) return "unavailable";

  const json = (await res.json().catch(() => null)) as { data?: Partial<Session> } | null;
  const next = json?.data;
  if (!next?.token || !next.refreshToken || !next.user) return "unavailable";

  const session: Session = { token: next.token, refreshToken: next.refreshToken, user: next.user };
  await store(session);
  current = session;
  publish();
  return "refreshed";
}

/**
 * Renews the access token that `stale` was, sharing one exchange among every
 * caller that saw a 401 at the same time. If another caller already renewed it,
 * there is nothing to exchange.
 */
export function refreshSession(stale: string): Promise<RefreshOutcome> {
  if (!current) return Promise.resolve("refused");
  if (current.token !== stale) return Promise.resolve("refreshed");
  if (!exchanging) {
    exchanging = exchange(current.refreshToken).finally(() => {
      exchanging = null;
    });
  }
  return exchanging;
}

function withToken(init: RequestInit, token: string | null): RequestInit {
  const headers: Record<string, string> = { ...((init.headers as Record<string, string> | undefined) ?? {}) };
  delete headers.Authorization;
  if (token) headers.Authorization = `Bearer ${token}`;
  return { ...init, headers };
}

/**
 * `fetch` with the current access token, renewed and retried once on a 401.
 *
 * Returns the server's response as `fetch` would, so callers keep their own
 * error handling. When the renewal is refused the original 401 comes back and
 * the session has already ended; when the network is down it comes back with
 * the session intact. Bodies must be strings (they are, everywhere in this app),
 * because the retry sends the same `init` again.
 */
export async function authFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const sent = current?.token ?? null;
  const res = await fetch(input, withToken(init, sent));
  if (res.status !== 401 || !sent) return watchTerms(res);

  const outcome = await refreshSession(sent);
  if (outcome !== "refreshed" || !current) return res;
  return watchTerms(await fetch(input, withToken(init, current.token)));
}
