import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Alert, Badge, Banner, Button, Rise, RouteCard, SlideUp } from "@/components/ui";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useAuth } from "@/context/AuthContext";
import { api, openNavigation } from "@/lib/request";
import { sastDateTime, type OperatorTrip } from "@/lib/group-trips";

import { color, radius, shadow, size, space, type } from "@/constants/theme";
/** A passenger in these states was booked on this trip, so they can be reported (threat model PL-4). */
const REPORTABLE = ["BOOKED", "BOARDED", "COMPLETED", "NO_SHOW"];

const PASSENGER_STATUS: Record<string, string> = {
  WAITING: "Agreed",
  CONFIRMING: "Deciding",
  BOOKED: "Not on board yet",
  BOARDED: "On board",
  COMPLETED: "Done",
  NO_SHOW: "Did not come",
};

/**
 * One group trip from the operator's side (docs/PLAN.md 3.9): who is coming,
 * by first name; boarding each passenger by the code on their phone; and
 * finishing the trip once it has left. Phone numbers and codes are never shown
 * here: the code is checked on the server.
 */
export default function GroupTripScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { token } = useAuth();
  const [trip, setTrip] = useState<OperatorTrip | null>(null);
  const [loading, setLoading] = useState(true);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    const res = await api<OperatorTrip[]>(token, "/api/group-trips/mine");
    if (res.ok && res.data) setTrip(res.data.find((t) => t.id === id) ?? null);
    setLoading(false);
  }, [id, token]);

  useEffect(() => {
    void load();
  }, [load]);

  const board = async () => {
    if (!/^\d{4}$/.test(code)) {
      setMessage({ ok: false, text: "The boarding code is 4 digits." });
      return;
    }
    setBusy(true);
    const res = await api<{ firstName: string; seats: number }>(token, `/api/group-trips/${id}/check-in`, {
      method: "POST",
      body: { code },
    });
    setBusy(false);
    setCode("");
    setMessage(
      res.ok && res.data
        ? { ok: true, text: `${res.data.firstName} is on board (${res.data.seats} seat${res.data.seats === 1 ? "" : "s"}).` }
        : { ok: false, text: res.error ?? "Try again." }
    );
    await load();
  };

  const finish = () =>
    Alert.alert(
      "Finish this trip?",
      "Passengers not on board are marked as not having come. Our fee on the fares of those who boarded is added to your statement.",
      [
        { text: "Not yet", style: "cancel" },
        {
          text: "Finish",
          onPress: async () => {
            setBusy(true);
            const res = await api<{ fares: number; fee: number }>(token, `/api/group-trips/${id}/complete`, { method: "POST" });
            setBusy(false);
            if (res.ok && res.data) {
              Alert.alert("Trip finished", `Fares R${res.data.fares.toFixed(2)}. Fee owed: R${res.data.fee.toFixed(2)}.`);
              router.back();
            } else {
              Alert.alert("Not finished", res.error ?? "Try again.");
            }
          },
        },
      ]
    );

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={color.brand} />
      </View>
    );
  }
  if (!trip) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>This trip is not yours, or it has finished.</Text>
      </View>
    );
  }

  const booked = trip.status === "BOOKED";
  const onBoard = trip.passengerList.filter((p) => p.status === "BOARDED").reduce((n, p) => n + p.seats, 0);
  const left = new Date(trip.departAt).getTime() <= Date.now();

  const toEvent = trip.direction === "TO_EVENT";
  const pickup = { label: "Pickup", title: trip.pickupPoint.name, detail: trip.pickupPoint.address };
  const venue = { label: toEvent ? "The event" : "From the event", title: trip.event.title, detail: trip.event.venue };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.scroll}>
      <Rise index={0}>
        <Text style={styles.title}>
          {toEvent ? "To" : "Back from"} {trip.event.title}
        </Text>
      </Rise>

      <Rise index={1}>
        <RouteCard
          from={toEvent ? pickup : venue}
          to={toEvent ? venue : { ...pickup, label: "Drop-off" }}
        >
          <Text style={styles.value}>Leaves {sastDateTime(trip.departAt)} from {trip.pickupPoint.name}</Text>
          <Button
            title="Directions to the pickup point"
            icon="navigate"
            variant="outline"
            size="md"
            onPress={() => openNavigation({ lat: trip.pickupPoint.lat, lng: trip.pickupPoint.lng, label: trip.pickupPoint.address })}
          />
        </RouteCard>
      </Rise>

      {trip.status === "COUNTERED" && (
        <Rise index={2}>
          <Banner
            tone="info"
            title={`Your counter: R${trip.counterPricePerSeat} a seat`}
            body={`It is with the passengers until ${trip.counterExpiresAt ? sastDateTime(trip.counterExpiresAt) : "it lapses"}. The trip is yours if they agree.`}
          />
        </Rise>
      )}

      <Rise index={3} style={styles.card}>
        <Text style={styles.cardTitle}>
          Passengers · {onBoard} of {trip.seats} seats on board
        </Text>
        {trip.passengerList.map((p, i) => (
          <View key={p.id} style={[styles.passenger, i === trip.passengerList.length - 1 && { borderBottomWidth: 0 }]}>
            <Text style={[styles.value, { flex: 1 }]}>
              {p.firstName} · {p.seats} seat{p.seats === 1 ? "" : "s"} · R{p.pricePerSeat}
            </Text>
            <View style={{ alignItems: "flex-end" }}>
              <Badge label={PASSENGER_STATUS[p.status] ?? p.status} tone={p.status === "BOARDED" ? "brand" : "neutral"} />
              {REPORTABLE.includes(p.status) && (
                <Pressable
                  onPress={() =>
                    router.push({ pathname: "/report", params: { kind: "trip", id: p.id, side: "OPERATOR", about: p.firstName } } as never)
                  }
                  accessibilityRole="button"
                  accessibilityLabel={`Report ${p.firstName}`}
                  style={styles.reportLink}
                >
                  <Text style={styles.reportText}>Report</Text>
                </Pressable>
              )}
            </View>
          </View>
        ))}
      </Rise>

      {booked && (
        <SlideUp style={styles.card}>
          <Text style={styles.cardTitle}>Board a passenger</Text>
          <Text style={styles.muted}>Type the 4-digit code on their phone.</Text>
          <View style={styles.row}>
            <TextInput
              value={code}
              onChangeText={(t) => setCode(t.replace(/\D/g, "").slice(0, 4))}
              keyboardType="number-pad"
              maxLength={4}
              placeholder="0000"
              placeholderTextColor={color.subtle}
              style={styles.codeInput}
              accessibilityLabel="Passenger's boarding code"
            />
            <Button title="Board" onPress={board} loading={busy} fullWidth={false} variant="secondary" />
          </View>
          {message && <Text style={{ color: message.ok ? color.brand : color.danger, marginTop: space.sm }}>{message.text}</Text>}
        </SlideUp>
      )}

      {booked && (
        <Rise index={4}>
          <Button title={left ? "Finish the trip" : "Finish (after departure)"} onPress={finish} disabled={busy || !left} />
        </Rise>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: color.surface },
  scroll: { padding: space.xl, paddingBottom: space.xxxl, gap: space.md },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: color.surface, padding: space.xl },
  title: { ...type.title },
  muted: { ...type.body, fontSize: 14, color: color.muted, marginTop: 2 },
  card: { backgroundColor: color.canvas, borderRadius: radius.xl, padding: space.xl, gap: space.xs, ...shadow.card },
  cardTitle: { ...type.heading, marginBottom: space.xs },
  passenger: {
    flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: space.md,
    paddingVertical: space.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.line,
  },
  value: { ...type.body, color: color.ink },
  reportLink: { minHeight: size.touch, justifyContent: "center" },
  reportText: { color: color.danger, fontSize: 13, fontWeight: "700" },
  row: { flexDirection: "row", gap: space.sm, marginTop: space.md, alignItems: "center" },
  codeInput: {
    flex: 1,
    height: size.field,
    backgroundColor: color.canvas,
    borderWidth: 1.5,
    borderColor: color.line,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    color: color.ink,
    fontSize: 24,
    letterSpacing: 8,
    textAlign: "center",
  },
});
