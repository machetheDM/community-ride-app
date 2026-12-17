import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Alert } from "@/components/ui";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useAuth } from "@/context/AuthContext";
import { API_URL } from "@/constants/api";
import { api, sastDateTime } from "@/lib/request";
import { REPORTABLE_TRIP_STATUSES, TRIP_STATUS, type MyTrip } from "@/lib/trips";

import { color } from "@/constants/theme";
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
        <ActivityIndicator color={color.brand} />
      </View>
    );
  }
  if (!trip) {
    return (
      <View style={styles.center}>
        <Text style={styles.muted}>This trip is not one of yours.</Text>
      </View>
    );
  }

  const status = TRIP_STATUS[trip.status] ?? { label: trip.status, color: color.muted };
  const v = trip.operator?.vehicle ?? null;

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 16, paddingBottom: 48 }}>
      <Text style={[styles.status, { color: status.color }]}>{status.label}</Text>
      <Text style={styles.title}>
        {trip.direction === "TO_EVENT" ? "To" : "Back from"} {trip.event.title}
      </Text>
      <Text style={styles.muted}>{trip.event.venue}</Text>

      <View style={styles.card}>
        <Row icon="location" label="Pickup" value={`${trip.pickupPoint.name}\n${trip.pickupPoint.address}`} />
        <Row icon="time" label="Leaves" value={trip.departAt ? sastDateTime(trip.departAt) : "When the trip is set"} />
        <Row icon="people" label="Seats" value={`${trip.seats} × R${trip.pricePerSeat} = R${trip.total.toFixed(2)}, paid to the operator`} />
      </View>

      {trip.status === "WAITING" && (
        <Text style={styles.note}>
          Your request is with the operators near your pickup point. Others leaving from there join the same trip.
        </Text>
      )}

      {trip.counter && (
        <View style={[styles.card, { borderColor: color.info, borderWidth: 1 }]}>
          <Text style={styles.cardTitle}>An operator offers R{trip.counter.pricePerSeat} a seat</Text>
          <Text style={styles.muted}>
            Everyone on this trip pays the same. Answer by {sastDateTime(trip.counter.expiresAt)}, or the offer lapses and
            your own price stands.
          </Text>
          <View style={[styles.row, { marginTop: 12 }]}>
            <TouchableOpacity style={[styles.button, { flex: 1 }]} onPress={() => answer(true)} disabled={busy}>
              <Text style={styles.buttonText}>Accept R{trip.counter.pricePerSeat}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.ghost, { flex: 1 }]} onPress={() => answer(false)} disabled={busy}>
              <Text style={styles.ghostText}>Decline</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {trip.operator && (
        <View style={styles.card}>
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
        </View>
      )}

      {trip.checkInCode && (
        <View style={[styles.card, { alignItems: "center" }]}>
          <Text style={styles.muted}>Show this code when you board</Text>
          <Text style={styles.code} accessibilityLabel={`Boarding code ${trip.checkInCode.split("").join(" ")}`}>
            {trip.checkInCode}
          </Text>
          <Text style={[styles.muted, { textAlign: "center" }]}>The operator types it in. Do not send it to anyone.</Text>
        </View>
      )}

      {trip.sharePath && (
        <TouchableOpacity style={styles.ghost} onPress={share}>
          <Ionicons name="share-social" size={18} color={color.brand} />
          <Text style={styles.ghostText}>Send the trip details to family</Text>
        </TouchableOpacity>
      )}

      {trip.operator && REPORTABLE_TRIP_STATUSES.includes(trip.status) && (
        <TouchableOpacity
          onPress={() =>
            router.push({
              pathname: "/report",
              params: { kind: "trip", id: trip.id, side: "PASSENGER", about: trip.operator?.firstName ?? "" },
            } as never)
          }
          style={{ marginTop: 20, alignItems: "center" }}
        >
          <Text style={{ color: color.danger, fontWeight: "600" }}>Report the operator</Text>
        </TouchableOpacity>
      )}

      {["WAITING", "CONFIRMING", "BOOKED"].includes(trip.status) && (
        <TouchableOpacity onPress={cancel} disabled={busy} style={{ marginTop: 20, alignItems: "center" }}>
          <Text style={{ color: color.danger, fontWeight: "600" }}>Cancel my seats</Text>
        </TouchableOpacity>
      )}
    </ScrollView>
  );
}

function Row({ icon, label, value }: { icon: keyof typeof Ionicons.glyphMap; label: string; value: string }) {
  return (
    <View style={[styles.row, { alignItems: "flex-start", marginBottom: 10 }]}>
      <Ionicons name={icon} size={18} color={color.brand} style={{ marginTop: 2 }} />
      <View style={{ flex: 1 }}>
        <Text style={styles.label}>{label}</Text>
        <Text style={styles.value}>{value}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: color.canvas },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: color.canvas, padding: 24 },
  status: { fontWeight: "800", textTransform: "uppercase", fontSize: 12 },
  title: { color: color.ink, fontSize: 22, fontWeight: "800", marginTop: 4 },
  muted: { color: color.muted, fontSize: 13, marginTop: 2 },
  note: { color: color.ink2, marginTop: 12, lineHeight: 20 },
  card: { backgroundColor: color.surface, borderRadius: 14, padding: 16, marginTop: 16 },
  cardTitle: { color: color.ink, fontSize: 17, fontWeight: "700", marginBottom: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  label: { color: color.muted, fontSize: 11, textTransform: "uppercase", fontWeight: "700" },
  value: { color: color.ink, fontSize: 15, marginTop: 2 },
  plate: { color: color.brand, fontSize: 28, fontWeight: "900", letterSpacing: 3, marginVertical: 6 },
  code: { color: color.ink, fontSize: 48, fontWeight: "900", letterSpacing: 12, marginVertical: 8 },
  button: { backgroundColor: color.ink, borderRadius: 12, paddingVertical: 13, alignItems: "center" },
  buttonText: { color: color.onInk, fontWeight: "800" },
  ghost: {
    flexDirection: "row",
    gap: 8,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: color.ink,
    borderRadius: 12,
    paddingVertical: 12,
    marginTop: 16,
  },
  ghostText: { color: color.brand, fontWeight: "700" },
});
