import { useCallback, useEffect, useState } from "react";
import type { ProductPhotoRef } from "@/components/ProductPhotos";
import { API_URL } from "@/constants/api";

export interface Product {
  id: string;
  name: string;
  description: string | null;
  price: string;
  isAvailable: boolean;
  /** Approved photos only, first one first (backlog R3). */
  photos?: ProductPhotoRef[];
}

export interface StoreDetail {
  id: string;
  name: string;
  description: string | null;
  address: string;
  lat: number;
  lng: number;
  isOpen: boolean;
  deliveryFee: string;
  minimumOrder: string;
  openTime: string | null;
  closeTime: string | null;
  categories: { id: string; name: string; products: Product[] }[];
  /** The shopping complex the store is in, when it is in one: it sets the fee and the delivery zone. */
  complex: { name: string; deliveryRadiusKm: number } | null;
}

/**
 * The stores read since the app started, so a product page opens at once with what the store
 * screen already has. It only ever fills the first frame: every screen asks the server again.
 */
const seen = new Map<string, StoreDetail>();

export function useStore(id: string | undefined) {
  const [store, setStore] = useState<StoreDetail | null>(() => (id ? seen.get(id) ?? null : null));
  const [loading, setLoading] = useState(!store);
  const [refreshing, setRefreshing] = useState(false);

  const read = useCallback(async () => {
    if (!id) { setLoading(false); return; }
    try {
      const res = await fetch(`${API_URL}/api/stores/${id}`);
      const json = await res.json();
      if (json.success) {
        seen.set(id, json.data);
        setStore(json.data);
      } else if (res.status === 404) {
        // Closed for good since it was last read: do not keep selling from memory.
        seen.delete(id);
        setStore(null);
      }
    } catch {
      // Offline: keep what is on screen.
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { void read(); }, [read]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    await read();
    setRefreshing(false);
  }, [read]);

  return { store, loading, refreshing, refresh };
}

export function findProduct(store: StoreDetail | null, productId: string): Product | null {
  return store?.categories.flatMap((c) => c.products).find((p) => p.id === productId) ?? null;
}

/** "Open till 20:00", "Closed, opens 08:00": the store's own hours, and only what it has set. */
export function hoursLine(store: Pick<StoreDetail, "isOpen" | "openTime" | "closeTime">): string {
  if (store.isOpen) return store.closeTime ? `Open till ${store.closeTime}` : "Open";
  return store.openTime ? `Closed, opens ${store.openTime}` : "Closed";
}

/** "R18" for whole rands, "R17.50" otherwise: how a price tag reads. */
export function shortRands(value: string | number): string {
  const n = Number(value);
  return Number.isInteger(n) ? `R${n}` : `R${n.toFixed(2)}`;
}
