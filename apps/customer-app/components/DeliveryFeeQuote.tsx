import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { API_URL } from "@/constants/api";
import { color, rands, type } from "@/constants/theme";
import { KeyValue, Skeleton } from "@/components/ui";
import { deliveryFeeSum, type DeliveryFeeBreakdown } from "@/lib/delivery-fee";

export type DeliveryQuote = DeliveryFeeBreakdown & { baseFee: string; fee: string };

/**
 * The server's delivery fee for a cart of `items` items (backlog R4). Null while it
 * loads, or if it could not be fetched: checkout shows no fee it was not sent, and
 * the order route works the fee out again when the order is placed.
 *
 * Waits a moment after the count changes, so tapping + five times asks once.
 */
export function useDeliveryQuote(storeId: string | undefined, items: number): DeliveryQuote | null {
  const [quote, setQuote] = useState<DeliveryQuote | null>(null);

  useEffect(() => {
    setQuote(null);
    if (!storeId || items < 1) return;
    let live = true;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(`${API_URL}/api/stores/${storeId}/delivery-fee?items=${items}`);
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
  }, [storeId, items]);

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
  return (
    <View>
      <KeyValue label="Delivery fee" value={rands(quote.fee)} />
      <Text testID="delivery-fee-sum" style={[type.caption, { color: color.muted, marginTop: -2, marginBottom: 4 }]}>
        {deliveryFeeSum(quote)}
      </Text>
    </View>
  );
}
