import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { AppState } from "react-native";
import * as SecureStore from "expo-secure-store";
import { API_URL } from "@/constants/api";

/** What is on offer besides deliveries (ADR 0024). The server refuses what is off; this only shows it. */
interface Services {
  rides: boolean;
  eventTrips: boolean;
}

const OFF: Services = { rides: false, eventTrips: false };
const KEY = "services";
const Context = createContext<Services>(OFF);

const read = (v: Partial<Services> | null | undefined): Services => ({ rides: v?.rides === true, eventTrips: v?.eventTrips === true });

/** Starts from the last answer this phone had, and asks again whenever the app is opened. */
export function ServicesProvider({ children }: { children: React.ReactNode }) {
  const [on, setOn] = useState<Services>(OFF);

  const ask = useCallback(async () => {
    try {
      const json = await (await fetch(`${API_URL}/api/services`)).json();
      if (!json.success) return;
      const next = read(json.data);
      setOn(next);
      await SecureStore.setItemAsync(KEY, JSON.stringify(next));
    } catch {
      // No signal: what the phone last knew stays.
    }
  }, []);

  useEffect(() => {
    let answered = false;
    SecureStore.getItemAsync(KEY)
      .then((saved) => { if (saved && !answered) setOn(read(JSON.parse(saved))); })
      .catch(() => {})
      .finally(() => { answered = true; void ask(); });
    const sub = AppState.addEventListener("change", (state) => { if (state === "active" && answered) void ask(); });
    return () => { answered = true; sub.remove(); };
  }, [ask]);

  const value = useMemo(() => on, [on.rides, on.eventTrips]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export const useServices = () => useContext(Context);
