import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { API_URL } from "@/constants/api";
import { color, rands, type } from "@/constants/theme";
import { KeyValue, Skeleton } from "@/components/ui";
import { deliveryFeeSum, shortRands, type DeliveryFeeBreakdown } from "@/lib/delivery-fee";

/** The server's distance from the store, the extra for it, and why we do not go there, if we do not. */
export interface DistanceQuote { km: number; fee: string; refusal: string | null }
export interface DistanceRule { freeKm: number; feePerKm: string; maxKm: number }
export type DeliveryQuote = DeliveryFeeBreakdown & { baseFee: string; fee: string; distance: DistanceQuote | null; rule: DistanceRule };

/** "5.2 km away. R5 more for each km started after 3 km." Null when distance costs nothing extra. */
export function distanceNote(distance: DistanceQuote | null, rule: DistanceRule): string | null {
  if (!(Number(rule.feePerKm) > 0)) return null;
  const extra = `${shortRands(rule.feePerKm)} more for each km started after ${rule.freeKm} km`;
  return distance ? `${distance.km.toFixed(1)} km away. ${extra}.` : `${extra}, once we know where it goes.`;
}

/**
 * The server's delivery fee for a cart of `items` items (backlog R4), to `point` once it is chosen.
 * A new `ask` fetches it again, after the server said the fee has changed. Null while it
 * loads, or if it could not be fetched: checkout shows no fee it was not sent, and
 * the order route works the fee out again when the order is placed.
 *
 * Waits a moment after the count changes, so tapping + five times asks once.
 */
export function useDeliveryQuote(storeId: string | undefined, items: number, point: { lat: number; lng: number } | null = null, ask = 0): DeliveryQuote | null {
  const [quote, setQuote] = useState<DeliveryQuote | null>(null);

  const lat = point?.lat;
  const lng = point?.lng;

  useEffect(() => {
    setQuote(null);
    if (!storeId || items < 1) return;
    let live = true;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`${API_URL}/api/stores/${storeId}/delivery-fee`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ items, lat, lng }),
        });
        const json = await res.json();
        if (live && res.ok && json.success) setQuote(json.data);
      } catch {
        // Left null: the basket shows the fee as not known yet rather than a guess.
      }
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [storeId, items, lat, lng, ask]);

  return quote;
}

/** The "Delivery fee" line of checkout, with the sum that makes it under it. */
export function DeliveryFeeLine({ quote }: { quote: DeliveryQuote | null }) {
  if (!quote) {
    return (
      <View accessibilityLabel="Working out the delivery fee" accessibilityRole="progressbar" style={{ paddingVertical: 6 }}>
        <Skeleton width="100%" height={16} />
      </View>
    );
  }
  if (quote.distance?.refusal) return <KeyValue label="Delivery fee" value="Too far" />;
  const note = distanceNote(quote.distance, quote.rule);
  return (
    <View>
      <KeyValue label="Delivery fee" value={rands(quote.fee)} />
      <Text testID="delivery-fee-sum" style={[type.caption, { color: color.muted, marginTop: -2, marginBottom: 4 }]}>
        {deliveryFeeSum(quote)}
      </Text>
      {note ? <Text style={[type.caption, { color: color.muted, marginBottom: 4 }]}>{note}</Text> : null}
    </View>
  );
}
