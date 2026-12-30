import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, Share, StyleSheet, Text, View } from "react-native";
import { OnGround, PageGround } from "@/components/brand/PageGround";
import { Alert, Button, Rise, RouteCard, SlideUp } from "@/components/ui";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useAuth } from "@/context/AuthContext";
import { API_URL } from "@/constants/api";
import { api, sastDateTime } from "@/lib/request";
import { REPORTABLE_TRIP_STATUSES, TRIP_STATUS, type MyTrip } from "@/lib/trips";

import { color, radius, shadow, space, type } from "@/constants/theme";
/**
 * One group trip from the passenger's side (docs/PLAN.md 3.6 and 3.9): where it
 * stands, a counter-offer to answer, and once booked the vehicle, the boarding
 * code and a link to send to family. The plate comes from the server only from
 * two hours before departure (threat model PL-4); until then the screen says
 * when it will appear. Once booked, the operator can be reported.
 */
export default function TripScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { token } = useAuth();
  const [trip, setTrip] = useState<MyTrip | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await api<MyTrip[]>(token, "/api/trip-requests");
    if (res.ok && res.data) setTrip(res.data.find((t) => t.id === id) ?? null);
    setLoading(false);
  }, [id, token]);

  useEffect(() => {
    void load();
  }, [load]);

  // While someone else's answer can still change it, look again every 15 seconds.
  const live = trip && ["WAITING", "CONFIRMING", "BOOKED"].includes(trip.status);
  useEffect(() => {
    if (!live) return;
    const timer = setInterval(() => void load(), 15_000);
    return () => clearInterval(timer);
  }, [live, load]);

  const act = async (path: string, body?: unknown) => {
    setBusy(true);
    const res = await api<MyTrip>(token, path, { method: "POST", body });
    setBusy(false);
    if (!res.ok) Alert.alert("That did not work", res.error ?? "Try again.");
    await load();
  };

  const answer = (accept: boolean) => act(`/api/trip-requests/${id}/respond`, { accept });

  const cancel = () =>
    Alert.alert("Cancel your seats?", "Your seats go back, and the operator is told.", [
      { text: "Keep them", style: "cancel" },
      { text: "Cancel", style: "destructive", onPress: () => void act(`/api/trip-requests/${id}/cancel`) },
    ]);

  const share = async () => {
    if (!trip?.sharePath || !trip.operator) return;
    const v = trip.operator.vehicle;
    await Share.share({
      message:
        `I'm taking a group trip to ${trip.event.title}, leaving ${trip.departAt ? sastDateTime(trip.departAt) : "soon"} ` +
        `from ${trip.pickupPoint.name}` +
        (v ? ` in a ${v.color} ${v.make} ${v.model}` : "") +
        (v?.licensePlate ? `, plate ${v.licensePlate}` : "") +
        `. Details: ${API_URL}${trip.sharePath}`,
    });
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <PageGround scene="road" />
        <ActivityIndicator color={color.brand} />
      </View>
    );
  }
  if (!trip) {
    return (
      <View style={styles.center}>
        <PageGround scene="road" />
        <Text style={styles.muted}>This trip is not one of yours.</Text>
      </View>
    );
  }

  const status = TRIP_STATUS[trip.status] ?? { label: trip.status, color: color.muted };
  const v = trip.operator?.vehicle ?? null;

  const toEvent = trip.direction === "TO_EVENT";
  const pickup = { label: "Pickup", title: trip.pickupPoint.name, detail: trip.pickupPoint.address };
  const venue = { label: toEvent ? "The event" : "From the event", title: trip.event.title, detail: trip.event.venue };

  return (
    <OnGround scene="road">
    <ScrollView style={styles.container} contentContainerStyle={styles.scroll}>
      <Rise index={0}>
        <Text style={[styles.status, { color: status.color }]}>{status.label}</Text>
        <Text style={styles.title}>
          {toEvent ? "To" : "Back from"} {trip.event.title}
        </Text>
      </Rise>

      <Rise index={1}>
        <RouteCard from={toEvent ? pickup : venue} to={toEvent ? venue : { ...pickup, label: "Drop-off" }}>
          <Row icon="time" label="Leaves" value={trip.departAt ? sastDateTime(trip.departAt) : "When the trip is set"} />
          <Row icon="people" label="Seats" value={`${trip.seats} × R${trip.pricePerSeat} = R${trip.total.toFixed(2)}, paid to the operator`} />
        </RouteCard>
      </Rise>

      {trip.status === "WAITING" && (
        <Rise index={2}>
          <Text style={styles.note}>
            Your request is with the operators near your pickup point. Others leaving from there join the same trip.
          </Text>
        </Rise>
      )}

      {trip.counter && (
        <SlideUp style={[styles.card, styles.offer]}>
          <Text style={styles.cardTitle}>An operator offers R{trip.counter.pricePerSeat} a seat</Text>
          <Text style={styles.muted}>
            Everyone on this trip pays the same. Answer by {sastDateTime(trip.counter.expiresAt)}, or the offer lapses and
            your own price stands.
          </Text>
          <View style={styles.actions}>
            <Button title={`Accept R${trip.counter.pricePerSeat}`} onPress={() => answer(true)} disabled={busy} fullWidth={false} style={{ flex: 1 }} />
            <Button title="Decline" variant="outline" onPress={() => answer(false)} disabled={busy} fullWidth={false} style={{ flex: 1 }} />
          </View>
        </SlideUp>
      )}

      {trip.operator && (
        <Rise index={3} style={styles.card}>
          <Text style={styles.cardTitle}>Your operator: {trip.operator.firstName}</Text>
          {v && (
            <>
              <Text style={styles.muted}>
                {v.color} {v.make} {v.model}
              </Text>
              {v.licensePlate ? (
                <>
                  <Text style={styles.plate}>{v.licensePlate}</Text>
                  <Text style={styles.muted}>Only get into the vehicle with this plate.</Text>
                </>
              ) : (
                <Text style={styles.note}>
                  The plate appears here from {sastDateTime(trip.operator.plateShownFrom)}, two hours before the trip leaves.
                  Check it before you get in.
                </Text>
              )}
            </>
          )}
        </Rise>
      )}

      {trip.checkInCode && (
        <SlideUp style={[styles.card, styles.codeCard]}>
          <Text style={styles.codeLabel}>Show this code when you board</Text>
          <Text style={styles.code} accessibilityLabel={`Boarding code ${trip.checkInCode.split("").join(" ")}`}>
            {trip.checkInCode}
          </Text>
          <Text style={[styles.codeLabel, { textAlign: "center" }]}>The operator types it in. Do not send it to anyone.</Text>
        </SlideUp>
      )}

      <Rise index={4} style={styles.footer}>
        {trip.sharePath && (
          <Button title="Send the trip details to family" icon="share-social" variant="outline" onPress={share} />
        )}

        {trip.operator && REPORTABLE_TRIP_STATUSES.includes(trip.status) && (
          <Button
            title="Report the operator"
            variant="ghost"
            onPress={() =>
              router.push({
                pathname: "/report",
                params: { kind: "trip", id: trip.id, side: "PASSENGER", about: trip.operator?.firstName ?? "" },
              } as never)
            }
          />
        )}

        {["WAITING", "CONFIRMING", "BOOKED"].includes(trip.status) && (
          <Button title="Cancel my seats" variant="danger" onPress={cancel} disabled={busy} />
        )}
      </Rise>
    </ScrollView>
    </OnGround>
  );
}

function Row({ icon, label, value }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Ionicons name={icon} size={18} color={color.brand} style={{ marginTop: 2 }} />
      <View style={{ flex: 1 }}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.value}>{value}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { padding: space.xl, paddingBottom: space.xxxl, gap: space.md },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: color.surface, padding: space.xl },
  status: { ...type.overline },
  title: { ...type.title, marginTop: space.xs },
  muted: { ...type.body, fontSize: 14, color: color.muted, marginTop: 2 },
  note: { ...type.body },
  card: { backgroundColor: color.canvas, borderRadius: radius.xl, padding: space.xl, gap: space.xs, ...shadow.card },
  offer: { borderWidth: 1.5, borderColor: color.info },
  actions: { flexDirection: "row", gap: space.md, marginTop: space.md },
  cardTitle: { ...type.heading, marginBottom: space.xs },
  row: { flexDirection: "row", alignItems: "flex-start", gap: space.md },
  label: { ...type.overline },
  value: { ...type.body, color: color.ink, marginTop: 2 },
  plate: { color: color.brand, fontSize: 28, fontWeight: "900", letterSpacing: 3, marginVertical: 6 },
  codeCard: { backgroundColor: color.ink, alignItems: "center", ...shadow.float },
  codeLabel: { ...type.body, fontSize: 14, color: color.onInkMuted },
  code: { color: color.onInk, fontSize: 48, fontWeight: "900", letterSpacing: 12, marginVertical: space.sm, fontVariant: ["tabular-nums"] },
  footer: { gap: space.sm, marginTop: space.md },
});
