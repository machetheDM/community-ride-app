import { useCallback, useRef, useState } from "react";
import * as Location from "expo-location";
import type { Address, LatLng } from "@ride/maps-service/client";
import { useMapsClient } from "@/hooks/useMapsClient";
import { Alert } from "@/components/ui";
import { BRAND } from "@/constants/brand";
import { metresBetween, pointLabel, SAME_PLACE_METRES } from "@/lib/place";

/** Where a delivery goes: the words, the exact point, and a note for the door. */
export interface DeliveryPlace {
  text: string;
  /** Null until it comes from the search, the phone's position or the map. */
  point: LatLng | null;
  /** How far out the phone's own position may be, in metres; null when a person chose the spot. */
  accuracy: number | null;
  note: string;
  locating: boolean;
  setNote: (note: string) => void;
  /** Typing: words with no point yet. */
  type: (text: string) => void;
  /** A place picked from the search. */
  pick: (address: Address) => void;
  /** Where the phone is now. */
  useHere: () => Promise<void>;
  /** The exact spot, pointed to on the map. */
  pinAt: (point: LatLng) => Promise<void>;
}

/** The delivery place for an order, a shopping list or the pharmacy: one behaviour for all three. */
export function useDeliveryPlace(): DeliveryPlace {
  const maps = useMapsClient();
  const [text, setText] = useState("");
  const [point, setPoint] = useState<LatLng | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [locating, setLocating] = useState(false);
  // Goes up on every change, so a name or a position that answers late cannot undo a newer one.
  const entry = useRef(0);

  const type = useCallback((next: string) => {
    entry.current += 1;
    setText(next);
    setPoint(null);
    setAccuracy(null);
  }, []);

  const pick = useCallback((address: Address) => {
    entry.current += 1;
    setText(address.formatted);
    setPoint({ lat: address.lat, lng: address.lng });
    setAccuracy(null);
  }, []);

  /** The point counts at once; its name follows, and without one the point is its own name. */
  const settle = useCallback(async (at: LatLng, fallback: string) => {
    const mine = ++entry.current;
    setPoint(at);
    setText(fallback);
    try {
      const named = await maps.reverseGeocode(at);
      if (entry.current === mine && named.named) setText(named.formatted);
    } catch {
      // Maps unreachable or over the limit: the point is what the rider follows.
    }
  }, [maps]);

  const useHere = useCallback(async () => {
    const mine = entry.current;
    setLocating(true);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== "granted") {
        Alert.alert("Location is off", `Allow ${BRAND} to use your location, or search for the place instead.`);
        return;
      }
      const here = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      if (entry.current !== mine) return;
      const at = { lat: here.coords.latitude, lng: here.coords.longitude };
      setAccuracy(here.coords.accuracy ?? null);
      await settle(at, pointLabel(at));
    } catch {
      Alert.alert("Could not find you", "Try again in the open, or search for the place instead.");
    } finally {
      setLocating(false);
    }
  }, [settle]);

  const pinAt = useCallback(async (at: LatLng) => {
    setAccuracy(null);
    // The gate of the place already named keeps its name, and so does an address they typed that
    // the search does not know (many streets here have no entry): no billed lookup.
    if (text && (!point || metresBetween(point, at) <= SAME_PLACE_METRES)) {
      entry.current += 1;
      setPoint(at);
      return;
    }
    await settle(at, pointLabel(at));
  }, [point, text, settle]);

  return { text, point, accuracy, note, locating, setNote, type, pick, useHere, pinAt };
}
