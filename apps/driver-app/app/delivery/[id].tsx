import React, { useCallback, useEffect, useState } from "react";
import { KeyboardAvoidingView, Linking, Platform, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Alert, Banner, Button, EmptyState, IconButton, KeyValue, MapCanvas, Rise, RouteCard, Skeleton, SlideUp } from "@/components/ui";
import { RouteMap } from "@ride/maps-service/native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useAuth } from "@/context/AuthContext";
import { api, openNavigation } from "@/lib/request";
import { PersonActions } from "@/components/PersonActions";
import { orderFeeSum } from "@/lib/delivery-fee";
import { color, radius, space, type, rands, shadow } from "@/constants/theme";
/** The order as its assigned rider sees it (GET /api/orders/{id}). */
interface RiderOrder {
  id: string;
  status: string;
  deliveryAddress: string;
  deliveryLat: number;
  deliveryLng: number;
  deliveryFee: string | number;
  deliveryBaseFee?: string | number | null;
  deliveryItemCount?: number | null;
  deliveryDiscountPercent?: number | null;
  total: string | number;
  paymentMethod: string;
  notes: string | null;
  /** An errand's landmark for the door; a store's order carries it in `notes`. */
  addressNote: string | null;
  store: { name: string; address: string; complex: string | null; lat?: number; lng?: number };
  /** The phone is present only while the delivery is this rider's and active. */
  customer: { name: string; phone?: string };
  items: { id: string; quantity: number; product: { name: string } }[];
  delivery: { id: string; status: string } | null;
}

const STAGE: Record<string, { title: string; hint: string }> = {
  ASSIGNED: { title: "Go to the store", hint: "Collect the order once the store has it ready." },
  PICKED_UP: { title: "Order collected", hint: "Tell the customer you are on your way." },
  EN_ROUTE: { title: "On the way", hint: "At the door, ask the customer for their 4-digit code." },
  DELIVERED: { title: "Delivered", hint: "Thank you. This delivery is complete." },
  FAILED: { title: "Not delivered", hint: "Support will follow up with the customer and the store." },
};

const STORE_STAGE: Record<string, string> = {
  CONFIRMED: "The store has accepted the order",
  PREPARING: "The store is preparing it",
  READY_FOR_PICKUP: "Ready to collect",
  OUT_FOR_DELIVERY: "Out for delivery",
};

/**
 * A scooter rider's delivery, step by step (docs/PLAN.md Phase 2.3 and 2.5).
 *
 * The server owns every rule: it refuses a pickup before the store marks the
 * order ready, and it refuses "delivered" without the customer's code. This
 * screen shows the server's own message when it does, so the rider reads why.
 */
export default function RiderDeliveryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { token } = useAuth();
  const [order, setOrder] = useState<RiderOrder | null>(null);
  const [loading, setLoading] = useState(true);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState("");

  const load = useCallback(async () => {
    // The saved sign-in is still being read: asking now answers 401 and reads as "not found".
    if (!token) return;
    const res = await api<RiderOrder>(token, `/api/orders/${id}`);
    if (res.ok && res.data) setOrder(res.data);
    // The API answers 404 for an order that is not this rider's, the same as for
    // one that does not exist. A dropped connection keeps what is on screen.
    else if (res.status === 404) setMissing(true);
    setLoading(false);
  }, [id, token]);

  useEffect(() => {
    void load();
  }, [load]);

  const status = order?.delivery?.status ?? "";
  const isActive = status === "ASSIGNED" || status === "PICKED_UP" || status === "EN_ROUTE";

  // The store's side changes while the rider waits (preparing, then ready).
  useEffect(() => {
    if (!isActive) return;
    const timer = setInterval(() => void load(), 10_000);
    return () => clearInterval(timer);
  }, [isActive, load]);

  const move = async (body: { status: string; handoverCode?: string; failReason?: string }) => {
    if (!order?.delivery) return;
    setBusy(true);
    setMessage(null);
    const res = await api(token, `/api/deliveries/${order.delivery.id}/status`, { method: "PATCH", body });
    setBusy(false);
    if (!res.ok) {
      setMessage(res.error);
      await load();
      return;
    }
    setCode("");
    setReporting(false);
    setReason("");
    await load();
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.page} edges={["bottom"]}>
        <View style={styles.scroll} accessibilityLabel="Loading the delivery" accessibilityRole="progressbar">
          <Skeleton height={72} rounded={radius.lg} />
          <Skeleton height={120} rounded={radius.lg} />
          <Skeleton height={120} rounded={radius.lg} />
        </View>
      </SafeAreaView>
    );
  }

  if (missing || !order || !order.delivery) {
    return (
      <SafeAreaView style={styles.page} edges={["bottom"]}>
        <EmptyState
          icon="cube-outline"
          tone="danger"
          title="Delivery not found"
          body="It may have been cancelled, or taken by another rider."
          action={{ title: "Back to deliveries", onPress: () => router.replace("/(tabs)") }}
        />
      </SafeAreaView>
    );
  }

  const stage = STAGE[status] ?? { title: status, hint: "" };
  const toStore = status === "ASSIGNED";
  const waitingForStore = toStore && order.status !== "READY_FOR_PICKUP";

  // The job in hand is the map (round 3): the store-to-door route behind the job's cards, or a
  // drawn town when the store's position is not known or the delivery is over.
  const storeAt = order.store.lat != null && order.store.lng != null ? { lat: order.store.lat, lng: order.store.lng } : null;
  return (
    <View style={styles.page}>
      <View style={StyleSheet.absoluteFill}>
        {storeAt && isActive ? (
          <RouteMap style={StyleSheet.absoluteFill} pickup={storeAt} dropoff={{ lat: order.deliveryLat, lng: order.deliveryLng }} />
        ) : (
          <MapCanvas />
        )}
      </View>
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
          <View style={styles.window} pointerEvents="none" />
          <Rise index={0} style={styles.stageBar}>
            <Text style={styles.stageTitle}>{stage.title}</Text>
            <Text style={styles.stageHint}>{stage.hint}</Text>
          </Rise>

          {/* From the store to the customer, with the step that matters now. */}
          <Rise index={1}>
            <RouteCard
              tone="frost"
              from={{
                label: "Collect from",
                title: order.store.name,
                detail: `${order.store.complex ? `${order.store.complex} · ` : ""}${order.store.address}`,
              }}
              to={{ label: "Deliver to", title: order.customer.name, detail: order.deliveryAddress }}
            >
              {isActive ? (
                <Text style={[styles.storeStage, order.status === "READY_FOR_PICKUP" && styles.storeStageReady]}>
                  {STORE_STAGE[order.status] ?? order.status}
                </Text>
              ) : null}
              {order.notes ? <Text style={styles.notes}>Note: {order.notes}</Text> : null}
              {order.addressNote ? <Text style={styles.notes}>At the door: {order.addressNote}</Text> : null}
              <View style={styles.routeActions}>
                {toStore ? (
                  <Button
                    title="Navigate to the store"
                    icon="navigate"
                    variant="outline"
                    size="md"
                    fullWidth={false}
                    style={{ flex: 1 }}
                    onPress={() => openNavigation({ lat: order.store.lat, lng: order.store.lng, label: order.store.address })}
                  />
                ) : null}
                {status === "PICKED_UP" || status === "EN_ROUTE" ? (
                  <Button
                    title="Navigate to the customer"
                    icon="navigate"
                    variant="outline"
                    size="md"
                    fullWidth={false}
                    style={{ flex: 1 }}
                    onPress={() => openNavigation({ lat: order.deliveryLat, lng: order.deliveryLng, label: order.deliveryAddress })}
                  />
                ) : null}
                {order.customer.phone ? (
                  <IconButton icon="call" label="Call the customer" variant="filled" onPress={() => Linking.openURL(`tel:${order.customer.phone}`)} />
                ) : null}
              </View>
            </RouteCard>
          </Rise>

          {/* What is in the bag */}
          <Rise index={2} style={styles.card}>
            <Text style={styles.label}>Order</Text>
            {order.items.map((item) => (
              <Text key={item.id} style={styles.item}>
                {item.quantity} × {item.product.name}
              </Text>
            ))}
            <View style={styles.totalRow}>
              <KeyValue
                label={order.paymentMethod === "CASH" ? "Collect in cash" : `Paid by ${order.paymentMethod.toLowerCase()}`}
                value={rands(order.total)}
                strong
              />
              <KeyValue label="Your delivery fee" value={rands(order.deliveryFee)} />
              {orderFeeSum(order) ? (
                <Text style={[type.caption, { color: color.muted }]}>{orderFeeSum(order)}</Text>
              ) : null}
            </View>
          </Rise>

          {message ? (
            <Banner tone="danger" title="That did not go through" body={message} />
          ) : null}

          {/* The one next step */}
          {status === "ASSIGNED" ? (
            <Button
              testID="collected"
              title={waitingForStore ? "Waiting for the store" : "I have collected the order"}
              icon={waitingForStore ? "time-outline" : "bag-check-outline"}
              loading={busy}
              disabled={waitingForStore}
              onPress={() => move({ status: "PICKED_UP" })}
            />
          ) : null}

          {status === "PICKED_UP" ? (
            <Button testID="on-my-way" title="I am on my way" icon="bicycle" loading={busy} onPress={() => move({ status: "EN_ROUTE" })} />
          ) : null}

          {status === "EN_ROUTE" ? (
            <SlideUp style={styles.card}>
              <Text style={styles.label}>Customer's code</Text>
              <Text style={styles.muted}>
                The customer has a 4-digit code in their app. Ask for it at the door; the delivery cannot be completed
                without it.
              </Text>
              <TextInput
                style={styles.codeInput}
                value={code}
                onChangeText={(t) => setCode(t.replace(/\D/g, "").slice(0, 4))}
                keyboardType="number-pad"
                maxLength={4}
                placeholder="• • • •"
                placeholderTextColor={color.subtle}
                testID="handover-code-input"
              />
              <Button
                testID="complete-delivery"
                title="Complete delivery"
                style={styles.inCard}
                loading={busy}
                disabled={code.length !== 4}
                onPress={() => move({ status: "DELIVERED", handoverCode: code })}
              />
            </SlideUp>
          ) : null}

          {/* Something went wrong on the road */}
          {status === "PICKED_UP" || status === "EN_ROUTE" ? (
            reporting ? (
              <View style={styles.card}>
                <Text style={styles.label}>What happened?</Text>
                <TextInput
                  style={styles.reasonInput}
                  value={reason}
                  onChangeText={setReason}
                  placeholder="e.g. nobody at the address, phone off"
                  placeholderTextColor={color.subtle}
                  multiline
                  maxLength={300}
                />
                <Button
                  title="Mark as not delivered"
                  variant="danger"
                  style={styles.inCard}
                  loading={busy}
                  disabled={reason.trim().length < 3}
                  onPress={() =>
                    Alert.alert("Mark as not delivered?", "Support will follow up. This cannot be undone.", [
                      { text: "Go back", style: "cancel" },
                      { text: "Not delivered", style: "destructive", onPress: () => move({ status: "FAILED", failReason: reason.trim() }) },
                    ])
                  }
                />
                <Button title="Never mind" variant="ghost" size="md" onPress={() => setReporting(false)} />
              </View>
            ) : (
              <Button title="I could not deliver this order" icon="alert-circle-outline" variant="ghost" size="md" onPress={() => setReporting(true)} />
            )
          ) : null}

          <PersonActions job="order" id={order.id} person="CUSTOMER" about="CUSTOMER" name={order.customer.name.split(" ")[0]} onBlocked={load} />

          {!isActive ? (
            <Button title="Back to deliveries" onPress={() => router.replace("/(tabs)")} />
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.sunken },
  container: { flex: 1 },
  window: { height: 170 },
  scroll: { padding: space.xl, paddingBottom: space.xxxl, gap: space.md },
  stageBar: { backgroundColor: color.ink, borderRadius: radius.xl, padding: space.xl, gap: space.xs },
  stageTitle: { ...type.title, fontSize: 20, color: color.onInk },
  stageHint: { ...type.body, fontSize: 14, color: color.onInkMuted },
  card: {
    backgroundColor: color.canvas, borderRadius: radius.xl, padding: space.xl, gap: space.sm, ...shadow.card,
  },
  label: { ...type.overline },
  cardTitle: { ...type.heading },
  muted: { ...type.body, fontSize: 14, color: color.muted },
  storeStage: { ...type.label, color: color.warn, marginTop: space.xs },
  storeStageReady: { color: color.brand },
  inCard: { marginTop: space.sm },
  routeActions: { flexDirection: "row", alignItems: "center", gap: space.sm, flexWrap: "wrap" },
  notes: { ...type.body, fontSize: 14, backgroundColor: color.warnSoft, color: color.ink, padding: space.md, borderRadius: radius.md },
  item: { ...type.body, color: color.ink },
  totalRow: { marginTop: space.xs, paddingTop: space.sm, borderTopWidth: 1, borderTopColor: color.line },
  codeInput: {
    marginTop: space.sm, height: 64, borderRadius: radius.md, borderWidth: 2, borderColor: color.ink,
    fontSize: 32, fontWeight: "800", letterSpacing: 12, textAlign: "center", color: color.ink, backgroundColor: color.canvas,
  },
  reasonInput: {
    minHeight: 88, borderRadius: radius.md, borderWidth: 1.5, borderColor: color.line, padding: space.md,
    fontSize: 16, color: color.ink, textAlignVertical: "top",
  },
});
