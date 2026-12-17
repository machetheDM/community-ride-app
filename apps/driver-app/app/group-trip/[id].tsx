import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { Alert } from "@/components/ui";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useAuth } from "@/context/AuthContext";
import { api, openNavigation } from "@/lib/request";
import { sastDateTime, type OperatorTrip } from "@/lib/group-trips";

import { color } from "@/constants/theme";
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

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 16, paddingBottom: 48 }}>
      <Text style={styles.title}>
        {trip.direction === "TO_EVENT" ? "To" : "Back from"} {trip.event.title}
      </Text>
      <Text style={styles.muted}>
        Leaves {sastDateTime(trip.departAt)} from {trip.pickupPoint.name}
      </Text>

      <TouchableOpacity
        style={styles.ghost}
        onPress={() => openNavigation({ lat: trip.pickupPoint.lat, lng: trip.pickupPoint.lng, label: trip.pickupPoint.address })}
      >
        <Ionicons name="navigate" size={18} color={color.brand} />
        <Text style={styles.ghostText}>Directions to the pickup point</Text>
      </TouchableOpacity>

      {trip.status === "COUNTERED" && (
        <Text style={styles.note}>
          Your counter of R{trip.counterPricePerSeat} a seat is with the passengers until{" "}
          {trip.counterExpiresAt ? sastDateTime(trip.counterExpiresAt) : "it lapses"}. The trip is yours if they agree.
        </Text>
      )}

      <View style={styles.card}>
        <Text style={styles.cardTitle}>
          Passengers · {onBoard} of {trip.seats} seats on board
        </Text>
        {trip.passengerList.map((p) => (
          <View key={p.id} style={styles.passenger}>
            <Text style={styles.value}>
              {p.firstName} · {p.seats} seat{p.seats === 1 ? "" : "s"} · R{p.pricePerSeat}
            </Text>
            <View style={{ alignItems: "flex-end" }}>
              <Text style={[styles.muted, p.status === "BOARDED" && { color: color.brand }]}>{PASSENGER_STATUS[p.status] ?? p.status}</Text>
              {REPORTABLE.includes(p.status) && (
                <TouchableOpacity
                  onPress={() =>
                    router.push({ pathname: "/report", params: { kind: "trip", id: p.id, side: "OPERATOR", about: p.firstName } } as never)
                  }
                  accessibilityLabel={`Report ${p.firstName}`}
                >
                  <Text style={{ color: color.danger, fontSize: 12, marginTop: 4 }}>Report</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        ))}
      </View>

      {booked && (
        <View style={styles.card}>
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
            />
            <TouchableOpacity style={styles.button} onPress={board} disabled={busy}>
              <Text style={styles.buttonText}>Board</Text>
            </TouchableOpacity>
          </View>
          {message && <Text style={{ color: message.ok ? color.brand : color.danger, marginTop: 8 }}>{message.text}</Text>}
        </View>
      )}

      {booked && (
        <TouchableOpacity style={[styles.button, { marginTop: 20 }, !left && { opacity: 0.5 }]} onPress={finish} disabled={busy || !left}>
          <Text style={styles.buttonText}>{left ? "Finish the trip" : "Finish (after departure)"}</Text>
        </TouchableOpacity>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: color.canvas },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: color.canvas, padding: 24 },
  title: { color: color.ink, fontSize: 22, fontWeight: "800" },
  muted: { color: color.muted, fontSize: 13, marginTop: 2 },
  note: { color: color.info, marginTop: 16, lineHeight: 20 },
  card: { backgroundColor: color.surface, borderRadius: 14, padding: 16, marginTop: 16 },
  cardTitle: { color: color.ink, fontWeight: "700", fontSize: 16, marginBottom: 6 },
  passenger: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: color.line },
  value: { color: color.ink },
  row: { flexDirection: "row", gap: 8, marginTop: 10, alignItems: "center" },
  codeInput: {
    flex: 1,
    backgroundColor: color.canvas,
    borderWidth: 1,
    borderColor: color.line,
    borderRadius: 10,
    padding: 12,
    color: color.ink,
    fontSize: 24,
    letterSpacing: 8,
    textAlign: "center",
  },
  button: { backgroundColor: color.ink, borderRadius: 10, paddingVertical: 14, paddingHorizontal: 18, alignItems: "center" },
  buttonText: { color: color.onInk, fontWeight: "800" },
  ghost: {
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: color.ink,
    borderRadius: 10,
    paddingVertical: 10,
    marginTop: 14,
  },
  ghostText: { color: color.brand, fontWeight: "700" },
});
