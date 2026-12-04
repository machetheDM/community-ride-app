import { useMemo } from "react";
import { createMapsClient, type MapsClient } from "@ride/maps-service/client";
import { useAuth } from "@/context/AuthContext";
import { API_URL } from "@/constants/api";
import { authFetch } from "@/lib/session";

/**
 * Client for the API's Maps proxy routes.
 *
 * Its requests go through `authFetch`, which sends the current access token and
 * renews it on a 401 (ADR 0010), so the client is rebuilt only on sign-in and
 * sign-out, not on every refresh. That keeps its identity stable across renders:
 * `AddressAutocomplete` holds it in a `useCallback` dependency array, and a fresh
 * object would restart the debounce.
 */
export function useMapsClient(): MapsClient {
  const { token } = useAuth();
  const signedIn = token !== null;
  return useMemo(() => createMapsClient({ baseUrl: API_URL, token: null, fetchImpl: authFetch }), [signedIn]);
}
