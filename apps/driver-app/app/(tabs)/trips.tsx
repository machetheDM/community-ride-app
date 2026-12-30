import React, { useCallback, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { OnGround } from "@/components/brand/PageGround";
import { useAuth } from "@/context/AuthContext";
import { GreenTop } from "@/components/GreenTop";
import { HomeNote, JobCard, Quiet, WorkHeading } from "@/components/OperatorKit";
import { useTabBarSpace } from "@/components/TabBar";
import { count } from "@/lib/count";
import { api } from "@/lib/request";
import { sastDateTime, type OperatorTrip, type Standing, type TripOffer } from "@/lib/group-trips";
import { headline } from "@/constants/fonts";
import { color, shadow, space, rands, type } from "@/constants/theme";
import { Alert, Badge, Button, ListGroup, ListRow, PressScale, Rise, Skeleton, TextField } from "@/components/ui";

/**
 * Group trips to events, for drivers (docs/PLAN.md 3.6, 3.7).
 *
 * Open trips the operator could take, with what the passengers offered. Take
 * one as it is, or counter once with a price per seat for everyone. Until an
 * admin has verified their documents (or while they owe over the limit) they
 * see why, and no trips.
 */
export default function TripsScreen() {
  const router = useRouter();
  const { token } = useAuth();
  const [standing, setStanding] = useState<Standing | null>(null);
  const [offers, setOffers] = useState<TripOffer[]>([]);
  const [mine, setMine] = useState<OperatorTrip[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [counterFor, setCounterFor] = useState<string | null>(null);
  const [counterPrice, setCounterPrice] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const tabBar = useTabBarSpace();

  const load = useCallback(async () => {
    if (!token) return;
    const [available, own] = await Promise.all([
      api<{ standing: Standing; trips: TripOffer[] }>(token, "/api/group-trips/available"),
      api<OperatorTrip[]>(token, "/api/group-trips/mine"),
    ]);
    if (available.ok && available.data) {
      setStanding(available.data.standing);
      setOffers(available.data.trips);
    }
    if (own.ok && own.data) setMine(own.data.filter((t) => t.status !== "COMPLETED"));
    setLoaded(true);
  }, [token]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const take = (offer: TripOffer) =>
    Alert.alert(
      "Take this trip?",
      `${offer.seats} passengers, R${offer.total.toFixed(2)} in fares, paid to you in cash. Our fee is recorded when you complete it.`,
      [
        { text: "Not yet", style: "cancel" },
        {
          text: "Take it",
          onPress: async () => {
            setBusy(offer.id);
            const res = await api<OperatorTrip>(token, `/api/group-trips/${offer.id}/accept`, { method: "POST" });
            setBusy(null);
            if (res.ok) router.push({ pathname: "/group-trip/[id]", params: { id: offer.id } } as never);
            else Alert.alert("Not taken", res.error ?? "Try again.");
            await load();
          },
        },
      ]
    );

  const sendCounter = async (offer: TripOffer) => {
    const price = Number(counterPrice.replace(",", "."));
    if (!Number.isFinite(price) || price <= 0) {
      Alert.alert("Price per seat", "Say what you would take a seat, in rands.");
      return;
    }
    setBusy(offer.id);
    const res = await api<OperatorTrip>(token, `/api/group-trips/${offer.id}/counter`, { method: "POST", body: { pricePerSeat: price } });
    setBusy(null);
    if (res.ok) {
      setCounterFor(null);
      setCounterPrice("");
      Alert.alert("Counter sent", "The passengers have 30 minutes to answer. The trip is held for you until then.");
    } else {
      Alert.alert("Counter not sent", res.error ?? "Try again.");
    }
    await load();
  };

  const heading = !loaded ? "Events near you"
    : offers.length === 0 ? "No open trips right now"
    : offers.length === 1 ? "One trip needs a driver"
    : `${offers.length} trips need a driver`;

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <OnGround scene="gather">
      <ScrollView
        style={styles.scroll}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: tabBar }}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={color.live} colors={[color.brand]} />}
      >
        <GreenTop label="Event trips" title={heading} picture="vehicleMinivan" small />

        {standing?.refusal ? (
          <PressScale onPress={() => router.push("/operator" as never)} accessibilityRole="button" accessibilityHint="Opens your documents and fees" containerStyle={styles.refusal}>
            <HomeNote title="You cannot take event trips yet" body={`${standing.refusal} Press to open your documents and fees.`} />
          </PressScale>
        ) : null}

        {mine.length > 0 ? (
          <>
            <WorkHeading title="Your trips" />
            {mine.map((t, i) => (
              <Rise key={t.id} index={i}>
                <PressScale
                  style={styles.mine}
                  onPress={() => router.push({ pathname: "/group-trip/[id]", params: { id: t.id } } as never)}
                  accessibilityRole="button"
                >
                  <Text style={styles.mineTitle}>{t.direction === "TO_EVENT" ? "To" : "Back from"} {t.event.title}</Text>
                  <Text style={type.body}>{sastDateTime(t.departAt)}, from {t.direction === "TO_EVENT" ? t.pickupPoint.name : t.event.venue}, {t.seats > 0 ? count(t.seats, "seat") : "everyone cancelled"}</Text>
                  <View style={{ marginTop: space.sm }}>
                    <Badge
                      label={t.status === "COUNTERED" ? `You asked R${t.counterPricePerSeat} a seat, waiting for answers` : "Booked to you"}
                      tone={t.status === "COUNTERED" ? "info" : "brand"}
                      dot
                    />
                  </View>
                </PressScale>
              </Rise>
            ))}
          </>
        ) : null}

        {!loaded ? <View style={styles.wait}><Skeleton height={280} rounded={28} /></View> : null}
        {loaded && !standing?.refusal && offers.length === 0 ? (
          <Quiet picture="vehicleMinivan" title="Nothing your vehicle can take" body="Trips show here when passengers ask to go to an event together. Pull down to check again." />
        ) : null}
        {offers.length > 0 ? <WorkHeading title="Open trips" /> : null}
        {offers.map((o, i) => {
          const meet = { label: o.direction === "TO_EVENT" ? "Meet at" : "Take them to", text: o.pickupPoint.name };
          const venue = { label: o.direction === "TO_EVENT" ? "Event" : "Fetch them at", text: `${o.event.venue}, ${o.distanceKm} km` };
          return (
            <JobCard
              key={o.id}
              index={i}
              title={`${o.direction === "TO_EVENT" ? "To" : "Back from"} ${o.event.title}`}
              subtitle={`Leaves ${sastDateTime(o.departAt)}`}
              amount={rands(o.total)}
              stops={o.direction === "TO_EVENT" ? [meet, venue] : [venue, meet]}
              facts={[
                { icon: "people-outline", text: `${count(o.seats, "seat")} booked` },
                ...(o.lowestPerSeat !== null ? [{ text: `from R${o.lowestPerSeat} a seat` }] : []),
                { icon: "cash-outline", text: "Cash" },
              ]}
              action={{ title: "Take this trip", onPress: () => take(o), loading: busy === o.id && counterFor !== o.id, disabled: busy !== null && busy !== o.id }}
            >
              {counterFor === o.id ? (
                <View style={styles.counter}>
                  <TextField
                    label="Your price a seat, for everyone (R)"
                    value={counterPrice}
                    onChangeText={setCounterPrice}
                    keyboardType="decimal-pad"
                    placeholder={`More than R${o.lowestPerSeat ?? o.floorPerSeat}`}
                    hint="You can ask once. The passengers have 30 minutes to answer."
                  />
                  <Button title="Send my price" size="md" variant="secondary" onPress={() => sendCounter(o)} loading={busy === o.id} />
                </View>
              ) : (
                <Button title="Offer another price" variant="ghost" size="md" style={styles.other} onPress={() => { setCounterPrice(""); setCounterFor(o.id); }} />
              )}
            </JobCard>
          );
        })}

        <ListGroup style={{ marginTop: space.md }}>
          <ListRow icon="document-text-outline" title="Documents and fees" subtitle="Four papers an admin checks before event trips" onPress={() => router.push("/operator" as never)} last />
        </ListGroup>
      </ScrollView>
      </OnGround>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: color.deep },
  scroll: { flex: 1 },
  refusal: { marginTop: space.md },
  mine: { marginHorizontal: space.xl, marginBottom: space.md, padding: 18, borderRadius: 28, backgroundColor: color.canvas, ...shadow.card },
  mineTitle: { ...headline, fontSize: 18, lineHeight: 23, letterSpacing: -0.4, color: color.ink },
  wait: { paddingHorizontal: space.xl, paddingTop: space.md },
  counter: { gap: space.md, marginTop: space.lg },
  other: { marginTop: space.xs },
});
