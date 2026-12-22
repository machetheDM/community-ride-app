import React, { createContext, useContext } from "react";

/**
 * True from the moment the splash starts to lift, and always after it. A screen that can be the
 * first one starts its own entrance then, so it is seen instead of playing under the splash.
 */
const SplashGone = createContext(true);

export function SplashGoneProvider({ gone, children }: { gone: boolean; children: React.ReactNode }) {
  return <SplashGone.Provider value={gone}>{children}</SplashGone.Provider>;
}

export const useSplashGone = () => useContext(SplashGone);
