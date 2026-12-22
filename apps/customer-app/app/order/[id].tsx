import React, { useCallback, useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { RouteMap } from "@ride/maps-service/native";
import { useAuth } from "@/context/AuthContext";
import { API_URL } from "@/constants/api";
import { authFetch } from "@/lib/session";
import { orderFeeSum } from "@/lib/delivery-fee";
import { color, radius, shadow, space, type, rands } from "@/constants/theme";
import { Button, EmptyState, KeyValue, Skeleton, Alert, PulseDot, Rise, RouteCard, RouteFill, RouteRunner, SlideUp } from "@/components/ui";

/** The order as its customer sees it (GET /api/orders/{id}). */
interface CustomerOrder {
  id: string;
  status: string;
  subtotal: string;
  deliveryFee: string;
  deliveryBaseFee?: string | null;
  deliveryItemCount?: number | null;
  deliveryDiscountPercent?: number | null;
  total: string;
  deliveryAddress: string;
  deliveryLat: number;
  deliveryLng: number;
  paymentMethod: string;
  cancelReason: string | null;
  createdAt: string;
  store: { name: string; address: string; complex: string | null };
  items: { id: string; quantity: number; totalPrice: string; product: { name: string } }[];
  delivery: {
    id: string;
    status: string;
    /** The customer's own code, until the delivery is over. Nobody else is sent it. */
    handoverCode?: string | null;
    rider: {
      name: string;
      vehicle?: { type: string; color: string; licensePlate: string } | null;
      /** Only between pickup and handover. */
      location?: { lat: number; lng: number } | null;
    } | null;
  } | null;
}

const STEPS = ["PENDING", "CONFIRMED", "PREPARING", "READY_FOR_PICKUP", "OUT_FOR_DELIVERY", "DELIVERED"] as const;

const STEP_LABEL: Record<string, string> = {
  PENDING: "Order placed",
  CONFIRMED: "Store accepted it",
  PREPARING: "Being prepared",
  READY_FOR_PICKUP: "Ready for the rider",
  OUT_FOR_DELIVERY: "On the way",
  DELIVERED: "Delivered",
};

function headline(order: CustomerOrder): string {
  if (order.status === "CANCELLED") return "Order cancelled";
  if (order.delivery?.status === "FAILED") return "We could not deliver this order";
  if (order.delivery?.status === "EN_ROUTE") return "Your rider is on the way";
  if (order.delivery?.status === "PICKED_UP") return "Your rider has your order";
  if (order.delivery?.status === "ASSIGNED" && order.status !== "DELIVERED") {
    return `${STEP_LABEL[order.status] ?? order.status} · a rider is assigned`;
  }
  return STEP_LABEL[order.status] ?? order.status;
}

/** Straight-line km between two points, for "about 1.2 km away". */
function kmBetween(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const h =
    Math.sin(rad(b.lat - a.lat) / 2) ** 2 +
    Math.sin(rad(b.lng - a.lng) / 2) ** 2 * Math.cos(rad(a.lat)) * Math.cos(rad(b.lat));
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * One order, followed to the door (docs/PLAN.md Phase 2.5 and 2.6): where it is
 * in the store, who is bringing it, where they are once they have it, and the
 * code to give them. The code is what makes "delivered" mean the customer has
 * the order, so it is shown large and explained.
 */
export default function OrderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { token } = useAuth();
  const router = useRouter();
  const [order, setOrder] = useState<CustomerOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [cancelling, setCancelling] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await authFetch(`${API_URL}/api/orders/${id}`, {
      });
      const json = await res.json();
      if (json.success) setOrder(json.data);
    } catch {
      // Keep what is on screen; the next refresh tries again.
    } finally {
      setLoading(false);
    }
  }, [id, token]);

  useEffect(() => {
    void load();
  }, [load]);

  const finished =
    order?.status === "DELIVERED" || order?.status === "CANCELLED" || order?.delivery?.status === "FAILED";

  useEffect(() => {
    if (!order || finished) return;
    const timer = setInterval(() => void load(), 8000);
    return () => clearInterval(timer);
  }, [order, finished, load]);

  const cancel = () => {
    Alert.alert("Cancel this order?", "The store has not accepted it yet, so it can still be cancelled.", [
      { text: "Keep it", style: "cancel" },
      {
        text: "Cancel order",
        style: "destructive",
        onPress: async () => {
          setCancelling(true);
          try {
            const res = await authFetch(`${API_URL}/api/orders/${id}/status`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ status: "CANCELLED" }),
            });
            const json = await res.json();
            if (!res.ok || !json.success) Alert.alert("Could not cancel", json.error ?? "Try again.");
          } catch {
            Alert.alert("Could not cancel", "No connection. Try again.");
          } finally {
            setCancelling(false);
            await load();
          }
        },
      },
    ]);
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.container} edges={["bottom"]}>
        <View style={styles.scroll} accessibilityLabel="Loading your order" accessibilityRole="progressbar">
          <Skeleton height={76} rounded={radius.xl} />
          <Skeleton height={150} rounded={radius.xl} />
          <Skeleton height={190} rounded={radius.xl} />
          <Skeleton height={140} rounded={radius.xl} />
        </View>
      </SafeAreaView>
    );
  }

  if (!order) {
    return (
      <SafeAreaView style={styles.container} edges={["bottom"]}>
        <EmptyState
          icon="receipt-outline"
          tone="danger"
          title="Could not open this order"
          body="Check your connection and try again."
          action={{ title: "Try again", onPress: () => { setLoading(true); void load(); } }}
        />
        <Button title="Back to your orders" variant="ghost" onPress={() => router.replace("/(tabs)/orders" as never)} fullWidth={false} style={{ alignSelf: "center" }} />
      </SafeAreaView>
    );
  }

  const delivery = order.delivery;
  const rider = delivery?.rider ?? null;
  const riderAt = rider?.location ?? null;
  const dropoff =
    order.deliveryLat && order.deliveryLng ? { lat: order.deliveryLat, lng: order.deliveryLng } : null;
  const stepIndex = STEPS.indexOf(order.status as (typeof STEPS)[number]);
  const cancelled = order.status === "CANCELLED";

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <ScrollView contentContainerStyle={styles.scroll}>
        <Rise index={0} style={[styles.statusBar, cancelled && styles.statusBarOff]}>
          <SlideUp key={headline(order)} distance={14}>
            <Text style={[styles.statusTitle, cancelled && styles.statusTitleOff]} accessibilityRole="header" accessibilityLiveRegion="polite">{headline(order)}</Text>
          </SlideUp>
          <Text style={styles.muted}>
            {order.store.name}
            {order.store.complex ? ` · ${order.store.complex}` : ""}
          </Text>
          {order.status === "OUT_FOR_DELIVERY" && delivery?.status !== "FAILED" ? <RouteRunner width={180} style={{ marginTop: space.xs }} /> : null}
          {cancelled && order.cancelReason ? <Text style={styles.muted}>Reason: {order.cancelReason}</Text> : null}
        </Rise>

        {/* The trip at a glance: from the store to the customer's door. */}
        <Rise index={1}>
          <RouteCard
            from={{ label: "From the store", title: order.store.name, detail: order.store.complex ?? order.store.address }}
            to={{ label: "To you", title: "Your address", detail: order.deliveryAddress }}
          />
        </Rise>

        {/* The code: what the rider needs from you at the door. */}
        {delivery?.handoverCode ? (
          <SlideUp style={styles.codeCard}>
            <Text style={[styles.label, { color: color.onInkMuted }]}>Your delivery code</Text>
            <Text style={styles.code} testID="handover-code">
              {delivery.handoverCode.split("").join(" ")}
            </Text>
            <Text style={[styles.muted, { color: color.onInkMuted, textAlign: "center" }]}>
              Give this code to the rider when your order is in your hands. They cannot mark it delivered without it,
              so do not share it before then.
            </Text>
          </SlideUp>
        ) : null}

        {/* Where the rider is, once they have the order. */}
        {riderAt && dropoff ? (
          <Rise index={2} style={styles.mapCard}>
            <RouteMap style={styles.map} pickup={riderAt} dropoff={dropoff} driver={riderAt} />
            <Text style={styles.mapNote}>
              About {kmBetween(riderAt, dropoff).toFixed(1)} km away, in a straight line
            </Text>
          </Rise>
        ) : null}

        {rider ? (
          <Rise index={3} style={styles.card}>
            <Text style={styles.label}>Your rider</Text>
            <View style={styles.riderRow}>
              <View style={styles.avatar}>
                <Ionicons name="bicycle" size={18} color={color.brand} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.cardTitle}>{rider.name}</Text>
                {rider.vehicle ? (
                  <Text style={styles.muted}>
                    {rider.vehicle.color} {rider.vehicle.type.toLowerCase()} · {rider.vehicle.licensePlate}
                  </Text>
                ) : null}
              </View>
            </View>
          </Rise>
        ) : null}

        {!cancelled ? (
          <Rise index={4} style={styles.card}>
            <Text style={styles.label}>Progress</Text>
            {STEPS.map((step, index) => {
              const done = stepIndex > index || order.status === "DELIVERED";
              const current = stepIndex === index && order.status !== "DELIVERED";
              const last = index === STEPS.length - 1;
              return (
                <View key={step} style={styles.stepRow} accessibilityLabel={`${STEP_LABEL[step]}${done ? ", done" : current ? ", now" : ""}`}>
                  <View style={styles.stepRail}>
                    {current ? <View style={styles.stepNow}><PulseDot size={12} /></View> : (
                      <View style={[styles.stepDot, done && styles.stepDotDone]}>
                        {done ? <Ionicons name="checkmark" size={12} color={color.onInk} /> : null}
                      </View>
                    )}
                    {!last ? <RouteFill vertical on={done} fill={color.brand} style={styles.stepLine} /> : null}
                  </View>
                  <Text style={[styles.stepText, (done || current) && styles.stepTextDone, current && styles.stepTextNow]}>
                    {STEP_LABEL[step]}
                  </Text>
                </View>
              );
            })}
          </Rise>
        ) : null}

        <Rise index={5} style={styles.card}>
          <Text style={styles.label}>Order</Text>
          {order.items.map((item) => (
            <KeyValue key={item.id} label={`${item.quantity} × ${item.product.name}`} value={rands(item.totalPrice)} />
          ))}
          <KeyValue label="Delivery" value={rands(order.deliveryFee)} />
          {orderFeeSum(order) ? <Text style={styles.muted}>{orderFeeSum(order)}</Text> : null}
          <View style={styles.totalRow}>
            <KeyValue label="Total" value={rands(order.total)} strong />
          </View>
          <Text style={styles.muted}>
            {order.paymentMethod === "CASH" ? "Pay the rider in cash" : `Paid by ${order.paymentMethod.toLowerCase()}`}
          </Text>
        </Rise>

        {order.status === "PENDING" ? (
          <Button title="Cancel order" variant="danger" onPress={cancel} loading={cancelling} />
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: color.surface },
  scroll: { padding: space.xl, paddingBottom: space.xxxl, gap: space.md },
  statusBar: { backgroundColor: color.brandSoft, borderRadius: radius.xl, padding: space.xl, gap: space.xs },
  statusBarOff: { backgroundColor: color.dangerSoft },
  statusTitle: { ...type.title, fontSize: 20, color: color.brand },
  statusTitleOff: { color: color.danger },
  card: { backgroundColor: color.canvas, borderRadius: radius.xl, padding: space.xl, gap: space.sm, ...shadow.card },
  codeCard: { backgroundColor: color.ink, borderRadius: radius.xl, padding: space.xl, gap: space.sm, alignItems: "center", ...shadow.float },
  code: { fontSize: 44, fontWeight: "800", color: color.onInk, letterSpacing: 8, fontVariant: ["tabular-nums"] },
  label: { ...type.overline },
  cardTitle: { ...type.heading },
  muted: { ...type.body, fontSize: 14, color: color.muted },
  // A map must clip, and iOS drops the shadow of a clipping view: a hairline edge instead.
  mapCard: { borderRadius: radius.xl, overflow: "hidden", backgroundColor: color.canvas, borderWidth: 1, borderColor: color.line },
  map: { height: 200 },
  mapNote: { ...type.label, color: color.ink2, padding: space.md },
  riderRow: { flexDirection: "row", alignItems: "center", gap: space.md, marginTop: space.xs },
  avatar: {
    width: 44, height: 44, borderRadius: 22, backgroundColor: color.brandSoft,
    alignItems: "center", justifyContent: "center",
  },
  stepRow: { flexDirection: "row", alignItems: "flex-start", gap: space.md },
  stepRail: { alignItems: "center", width: 22 },
  stepDot: {
    width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: color.lineStrong, backgroundColor: color.canvas,
    alignItems: "center", justifyContent: "center",
  },
  stepDotDone: { backgroundColor: color.brand, borderColor: color.brand },
  stepNow: { width: 22, height: 22, alignItems: "center", justifyContent: "center" },
  stepLine: { width: 2, height: 18, backgroundColor: color.line },
  stepText: { ...type.body, color: color.muted, paddingTop: 1 },
  stepTextDone: { color: color.ink },
  stepTextNow: { fontWeight: "700" },
  totalRow: { marginTop: space.xs, paddingTop: space.sm, borderTopWidth: 1, borderTopColor: color.line },
});
