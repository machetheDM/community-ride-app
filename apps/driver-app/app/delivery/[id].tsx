import React, { useCallback, useEffect, useState } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { RouteMap } from "@ride/maps-service/native";
import { PageGround } from "@/components/brand/PageGround";
import { useAuth } from "@/context/AuthContext";
import { useJobFee } from "@/hooks/useJobFee";
import { api, openNavigation } from "@/lib/request";
import { CashLine, CodePad, DoneScreen, DoorNote, GoButton, JobHeading, JobPerson, JobScreen, StopStrip } from "@/components/JobKit";
import { PersonActions } from "@/components/PersonActions";
import { count } from "@/lib/count";
import { orderFeeSum } from "@/lib/delivery-fee";
import { color, radius, space, type, rands } from "@/constants/theme";
import { Alert, Banner, Button, EmptyState, MapCanvas, Sheet, Skeleton, TextField } from "@/components/ui";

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
  deliveryDistanceFee?: string | number | null;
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
 * "I am at the door" is this screen's own step: it only brings up the keys for the code.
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
  const [atDoor, setAtDoor] = useState(false);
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
  const fee = useJobFee(token, "DELIVERY", order?.delivery?.id, status === "DELIVERED");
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
      setCode("");
      setReporting(false);
      await load();
      return;
    }
    setCode("");
    setReporting(false);
    setReason("");
    await load();
  };

  const home = () => router.replace("/(tabs)");

  if (loading) {
    return (
      <SafeAreaView style={styles.blank}>
        <PageGround scene="road" />
        <View style={styles.pad} accessibilityLabel="Loading the delivery" accessibilityRole="progressbar">
          <Skeleton height={280} rounded={radius.xl} />
          <Skeleton height={64} rounded={radius.xl} />
          <Skeleton height={120} rounded={radius.xl} />
        </View>
      </SafeAreaView>
    );
  }

  if (missing || !order || !order.delivery) {
    return (
      <SafeAreaView style={styles.blank}>
        <PageGround scene="road" />
        <EmptyState
          icon="cube-outline"
          tone="danger"
          title="Delivery not found"
          body="It may have been cancelled, or taken by another rider."
          action={{ title: "Back to deliveries", onPress: home }}
        />
      </SafeAreaView>
    );
  }

  const firstName = order.customer.name.split(" ")[0];
  const people = <PersonActions job="order" id={order.id} person="CUSTOMER" about="CUSTOMER" name={firstName} onBlocked={load} />;
  const cash = order.paymentMethod === "CASH";

  if (status === "DELIVERED") {
    return (
      <DoneScreen
        picture="parcel"
        title="Delivered"
        detail={`${firstName}’s code matched.`}
        rows={[
          { label: cash ? "You collected" : `Paid by ${order.paymentMethod.toLowerCase()}`, value: rands(order.total) },
          { label: "Your delivery fee", value: rands(order.deliveryFee) },
          ...(fee === null ? [] : [
            { label: "Our fee, added to what you owe", value: rands(fee) },
            { label: "You keep from the fee", value: rands(Number(order.deliveryFee) - fee) },
          ]),
        ]}
        action="Find the next one"
        onAction={home}
      >
        {people}
      </DoneScreen>
    );
  }

  const toStore = status === "ASSIGNED";
  const ready = order.status === "READY_FOR_PICKUP";
  const door = status === "EN_ROUTE" && atDoor;
  const storeAt = order.store.lat != null && order.store.lng != null ? { lat: order.store.lat, lng: order.store.lng } : null;
  const storePlace = `${order.store.complex ? `${order.store.complex}, ` : ""}${order.store.address}`;
  const heading =
    status === "FAILED" ? { title: "Not delivered", detail: "Support will follow up with the customer and the store." }
    : toStore ? { title: "Go to the store", detail: `${order.store.name}, ${storePlace}` }
    : status === "PICKED_UP" ? { title: "Order collected", detail: `Tell ${firstName} you are on your way.` }
    : door ? { title: `Ask for ${firstName}’s code`, detail: "Four digits, in their app. The delivery cannot be completed without it." }
    : { title: `Take it to ${firstName}`, detail: order.deliveryAddress };

  const footer = !isActive ? (
    <GoButton title="Back to deliveries" onPress={home} />
  ) : toStore ? (
    <GoButton
      testID="collected"
      title={ready ? "I have collected it" : "Waiting for the store"}
      icon="checkmark"
      loading={busy}
      disabled={!ready}
      onPress={() => move({ status: "PICKED_UP" })}
    />
  ) : status === "PICKED_UP" ? (
    <GoButton testID="on-my-way" title="I am on my way" loading={busy} onPress={() => move({ status: "EN_ROUTE" })} />
  ) : door ? (
    <GoButton
      testID="complete-delivery"
      title={code.length === 4 ? "Complete delivery" : "Type the 4 digits"}
      icon="checkmark"
      loading={busy}
      disabled={code.length !== 4}
      onPress={() => move({ status: "DELIVERED", handoverCode: code })}
    />
  ) : (
    <GoButton testID="at-the-door" title="I am at the door" icon="home" onPress={() => setAtDoor(true)} />
  );

  return (
    <>
      <JobScreen
        onBack={() => (door ? setAtDoor(false) : router.canGoBack() ? router.back() : home())}
        onDirections={isActive ? () => openNavigation(toStore
          ? { lat: order.store.lat, lng: order.store.lng, label: order.store.address }
          : { lat: order.deliveryLat, lng: order.deliveryLng, label: order.deliveryAddress }) : undefined}
        // The store-to-door route, or a drawn town when the store's position is not known or the delivery is over.
        map={storeAt && isActive ? (
          <RouteMap style={StyleSheet.absoluteFill} pickup={storeAt} dropoff={{ lat: order.deliveryLat, lng: order.deliveryLng }} />
        ) : <MapCanvas />}
        tall={door}
        footer={footer}
      >
        {isActive ? <StopStrip stops={["Store", "On the road", "Door"]} at={toStore ? 0 : door ? 2 : 1} picture="parcel" /> : null}
        <JobHeading title={heading.title} detail={heading.detail} />
        {message ? <Banner tone="danger" title="That did not go through" body={message} /> : null}
        {door ? <CodePad code={code} onChange={setCode} /> : null}
        {isActive && !door ? (
          <>
            {toStore ? (
              <JobPerson
                name={STORE_STAGE[order.status] ?? order.status}
                detail={`${count(order.items.reduce((n, i) => n + i.quantity, 0), "item")} for ${firstName}`}
                picture="parcel"
              />
            ) : null}
            {order.addressNote ? <DoorNote text={order.addressNote} /> : null}
            {order.notes ? <DoorNote text={order.notes} /> : null}
            <JobPerson face={{ job: "ORDER", id: order.id, about: "CUSTOMER" }} name={order.customer.name} detail={toStore ? order.deliveryAddress : undefined} onCall={order.customer.phone ? () => void Linking.openURL(`tel:${order.customer.phone}`) : undefined} />
          </>
        ) : null}
        <CashLine
          label={cash ? "Collect in cash" : `Paid by ${order.paymentMethod.toLowerCase()}`}
          detail={`Your delivery fee: ${rands(order.deliveryFee)}`}
          amount={rands(order.total)}
        />
        {!door && order.items.length > 0 ? (
          <View style={styles.items}>
            <Text style={type.label}>In the bag</Text>
            {order.items.map((item) => (
              <Text key={item.id} style={styles.item}>{item.quantity} × {item.product.name}</Text>
            ))}
            {orderFeeSum(order) ? <Text style={styles.sum}>Delivery fee: {orderFeeSum(order)}</Text> : null}
          </View>
        ) : null}
        {/* Something went wrong on the road */}
        {status === "PICKED_UP" || status === "EN_ROUTE" ? (
          <Button title="I could not deliver this order" icon="alert-circle-outline" variant="ghost" size="md" onPress={() => setReporting(true)} testID="could-not-deliver" />
        ) : null}
        {people}
      </JobScreen>

      <Sheet
        visible={reporting}
        title="What happened?"
        onClose={() => setReporting(false)}
        locked={busy}
        footer={
          <Button
            title="Mark as not delivered"
            variant="danger"
            loading={busy}
            disabled={reason.trim().length < 3}
            onPress={() =>
              Alert.alert("Mark as not delivered?", "Support will follow up. This cannot be undone.", [
                { text: "Go back", style: "cancel" },
                { text: "Not delivered", style: "destructive", onPress: () => move({ status: "FAILED", failReason: reason.trim() }) },
              ])
            }
          />
        }
      >
        <TextField label="In your own words" hint="Such as: nobody at the address, phone off" value={reason} onChangeText={setReason} multiline maxLength={300} />
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  blank: { flex: 1, backgroundColor: color.surface },
  pad: { padding: space.xl, gap: space.md },
  items: { paddingHorizontal: space.xs, gap: 2 },
  item: { ...type.body, color: color.ink },
  sum: { ...type.caption, marginTop: space.xs },
});
