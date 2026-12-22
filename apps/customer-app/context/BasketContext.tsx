import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import type { Product } from "@/lib/stores";

export interface BasketItem {
  product: Product;
  qty: number;
}
type Basket = Record<string, BasketItem>;

/** The server's own limit for one line of an order (apps/api/src/lib/validate.ts). */
export const MAX_QTY = 99;

interface BasketValue {
  baskets: Record<string, Basket>;
  setQty: (storeId: string, product: Product, change: (qty: number) => number) => void;
  sync: (storeId: string, products: Product[]) => void;
  clear: (storeId: string) => void;
}
const BasketContext = createContext<BasketValue | null>(null);

/**
 * What is in the basket, one basket per store because an order goes to one store. It is shared
 * by the store's shelf and the product page, and lives only while the app is open and the same
 * person is signed in: nothing is written to the phone.
 */
export function BasketProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const [baskets, setBaskets] = useState<Record<string, Basket>>({});

  // Someone else signing in on this phone must not find the last person's shopping.
  useEffect(() => { setBaskets({}); }, [user?.id]);

  const setQty = useCallback<BasketValue["setQty"]>((storeId, product, change) => {
    setBaskets((all) => {
      const basket = { ...all[storeId] };
      const qty = Math.min(MAX_QTY, change(basket[product.id]?.qty ?? 0));
      if (qty > 0) basket[product.id] = { product, qty };
      else delete basket[product.id];
      return { ...all, [storeId]: basket };
    });
  }, []);

  /** The store was read again: take its prices, and drop what it no longer sells. */
  const sync = useCallback<BasketValue["sync"]>((storeId, products) => {
    setBaskets((all) => {
      const basket = all[storeId];
      if (!basket || Object.keys(basket).length === 0) return all;
      const now = new Map(products.map((p) => [p.id, p]));
      const next: Basket = {};
      for (const [id, item] of Object.entries(basket)) {
        const product = now.get(id);
        if (product?.isAvailable) next[id] = { product, qty: item.qty };
      }
      return { ...all, [storeId]: next };
    });
  }, []);

  const clear = useCallback((storeId: string) => {
    setBaskets((all) => ({ ...all, [storeId]: {} }));
  }, []);

  const value = useMemo(() => ({ baskets, setQty, sync, clear }), [baskets, setQty, sync, clear]);
  return <BasketContext.Provider value={value}>{children}</BasketContext.Provider>;
}

const NOTHING: Basket = {};

export function useBasket(storeId: string | undefined) {
  const ctx = useContext(BasketContext);
  if (!ctx) throw new Error("useBasket must be used inside BasketProvider");
  const { baskets, setQty, sync, clear } = ctx;
  const id = storeId ?? "";
  const basket = baskets[id] ?? NOTHING;
  const items = Object.values(basket);
  return {
    items,
    count: items.reduce((sum, i) => sum + i.qty, 0),
    /** The goods alone. The delivery fee is the server's (useDeliveryQuote), never worked out here. */
    subtotal: items.reduce((sum, i) => sum + Number(i.product.price) * i.qty, 0),
    qtyOf: (productId: string) => basket[productId]?.qty ?? 0,
    add: useCallback((product: Product, n = 1) => setQty(id, product, (q) => q + n), [id, setQty]),
    removeOne: useCallback((product: Product) => setQty(id, product, (q) => q - 1), [id, setQty]),
    sync: useCallback((products: Product[]) => sync(id, products), [id, sync]),
    clear: useCallback(() => clear(id), [id, clear]),
  };
}
