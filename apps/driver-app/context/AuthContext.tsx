import React, { createContext, useContext, useEffect, useState } from "react";
import {
  endSession,
  endSessionEverywhere,
  loadSession,
  startSession,
  subscribe,
  type AuthUser,
  type Session,
} from "@/lib/session";

export type { AuthUser, Session } from "@/lib/session";

/**
 * The session as React sees it. The tokens themselves, the refresh and secure
 * storage live in `lib/session.ts` (ADR 0010); this mirrors them into state so
 * screens re-render, and so the navigation guard returns to sign-in the moment a
 * refresh is refused.
 */
interface AuthContextValue {
  user: AuthUser | null;
  /** The current access token. Requests go through `authFetch`, which always sends the newest one. */
  token: string | null;
  isLoading: boolean;
  signIn: (session: Session) => Promise<void>;
  /** Signs out on this phone. Works offline. */
  signOut: () => Promise<void>;
  /** Signs out on every device. False when the server could not be reached; the user stays signed in. */
  signOutEverywhere: () => Promise<boolean>;
  updateUser: (partial: Partial<AuthUser>) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = subscribe((session) => {
      setToken(session?.token ?? null);
      setUser(session?.user ?? null);
    });
    (async () => {
      try {
        const session = await loadSession();
        setToken(session?.token ?? null);
        setUser(session?.user ?? null);
      } finally {
        setIsLoading(false);
      }
    })();
    return unsubscribe;
  }, []);

  const updateUser = (partial: Partial<AuthUser>) => {
    setUser((prev) => (prev ? { ...prev, ...partial } : prev));
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isLoading,
        signIn: startSession,
        signOut: endSession,
        signOutEverywhere: endSessionEverywhere,
        updateUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
