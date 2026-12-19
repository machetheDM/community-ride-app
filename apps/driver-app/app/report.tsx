import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Linking, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/request";
import { sastDateTime } from "@/lib/group-trips";
import { REPORT_CATEGORIES, REPORT_NOTE_MAX, REPORT_NOTE_MIN, type MyReport, type ReportSide } from "@/lib/reports";

import { color, shadow, radius, space } from "@/constants/theme";
/**
 * Reporting the other person on a trip (threat model PL-4). Opened from a trip
 * or a ride with the trip's id and which side the caller is on; the server
 * checks both again from the database. One report per trip: if one was sent,
 * this screen says so instead of offering another. The person reported is not
 * told who reported them.
 */
export default function ReportScreen() {
  const params = useLocalSearchParams<{ kind: string; id: string; side: string; about: string }>();
  const router = useRouter();
  const { token } = useAuth();
  const side: ReportSide = params.side === "OPERATOR" ? "OPERATOR" : "PASSENGER";
  const ride = params.kind === "ride";
  const [existing, setExisting] = useState<MyReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await api<MyReport[]>(token, "/api/reports/mine");
    if (res.ok && res.data) {
      setExisting(res.data.find((r) => (ride ? r.rideId === params.id : r.tripRequestId === params.id)) ?? null);
    }
    setLoading(false);
  }, [token, ride, params.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const send = async () => {
    if (!category) return setError("Choose what happened.");
    if (note.trim().length < REPORT_NOTE_MIN) return setError("Say in a sentence what happened.");
    setBusy(true);
    setError(null);
    const path = ride ? `/api/rides/${params.id}/report` : `/api/trip-requests/${params.id}/report`;
    const res = await api<MyReport>(token, path, { method: "POST", body: { category, note: note.trim() } });
    setBusy(false);
    if (res.ok && res.data) setExisting(res.data);
    else setError(res.error ?? "Try again.");
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator color={color.brand} />
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: 16, paddingBottom: 48 }} keyboardShouldPersistTaps="handled">
      <View style={styles.danger}>
        <Ionicons name="warning" size={18} color={color.danger} />
        <Text style={styles.dangerText}>
          In danger now? Call the police on 10111, or 112 from a cellphone. A report here is read by our team, not by
          emergency services.
        </Text>
      </View>
      <TouchableOpacity style={styles.call} onPress={() => void Linking.openURL("tel:10111")}>
        <Ionicons name="call" size={16} color={color.danger} />
        <Text style={styles.callText}>Call 10111</Text>
      </TouchableOpacity>

      {existing ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>You reported this trip</Text>
          <Text style={styles.muted}>
            Sent {sastDateTime(existing.createdAt)}.{" "}
            {existing.status === "REVIEWED" && existing.reviewedAt
              ? `Our team reviewed it on ${sastDateTime(existing.reviewedAt)}.`
              : "Our team will review it and may contact you."}
          </Text>
          <Text style={[styles.muted, { marginTop: 8 }]}>
            {params.about || "The person you reported"} is not told who sent it.
          </Text>
          <TouchableOpacity style={styles.ghost} onPress={() => router.back()}>
            <Text style={styles.ghostText}>Back to the trip</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <>
          <Text style={styles.title}>Report {params.about || (side === "PASSENGER" ? "the operator" : "this passenger")}</Text>
          <Text style={styles.muted}>Our team reads every report. They are not told who sent it.</Text>

          <Text style={styles.label}>What happened</Text>
          {REPORT_CATEGORIES[side].map((c) => (
            <TouchableOpacity
              key={c.value}
              style={[styles.option, category === c.value && styles.optionOn]}
              onPress={() => setCategory(c.value)}
              accessibilityRole="radio"
              accessibilityState={{ selected: category === c.value }}
            >
              <Ionicons name={category === c.value ? "radio-button-on" : "radio-button-off"} size={18} color={color.brand} />
              <Text style={styles.optionText}>{c.label}</Text>
            </TouchableOpacity>
          ))}

          <Text style={styles.label}>In a few words</Text>
          <TextInput
            value={note}
            onChangeText={(t) => setNote(t.slice(0, REPORT_NOTE_MAX))}
            multiline
            maxLength={REPORT_NOTE_MAX}
            placeholder="What happened, and when"
            placeholderTextColor={color.subtle}
            style={styles.input}
          />
          <Text style={styles.counter}>
            {note.length}/{REPORT_NOTE_MAX}
          </Text>

          {error && <Text style={styles.error}>{error}</Text>}
          <TouchableOpacity style={[styles.button, busy && { opacity: 0.6 }]} onPress={send} disabled={busy}>
            <Text style={styles.buttonText}>{busy ? "Sending…" : "Send the report"}</Text>
          </TouchableOpacity>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: color.surface },
  center: { flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: color.surface, padding: 24 },
  title: { color: color.ink, fontSize: 22, fontWeight: "800", marginTop: 16 },
  muted: { color: color.muted, fontSize: 13, marginTop: 4, lineHeight: 19 },
  label: { color: color.muted, fontSize: 11, textTransform: "uppercase", fontWeight: "700", marginTop: 20, marginBottom: 8 },
  danger: { flexDirection: "row", gap: 10, backgroundColor: color.dangerSoft, borderRadius: 12, padding: 12 },
  dangerText: { color: color.danger, flex: 1, lineHeight: 19 },
  call: { flexDirection: "row", gap: 6, alignItems: "center", alignSelf: "flex-start", marginTop: 8, padding: 6 },
  callText: { color: color.danger, fontWeight: "700" },
  card: { backgroundColor: color.canvas, borderRadius: radius.xl, padding: space.xl, marginTop: space.lg, ...shadow.card },
  cardTitle: { color: color.ink, fontSize: 17, fontWeight: "700" },
  option: { flexDirection: "row", gap: 10, alignItems: "center", backgroundColor: color.canvas, borderRadius: radius.lg, padding: space.md, minHeight: 48, marginBottom: space.sm },
  optionOn: { borderWidth: 1, borderColor: color.ink },
  optionText: { color: color.ink, flex: 1 },
  input: {
    backgroundColor: color.canvas,
    borderRadius: 10,
    padding: 12,
    color: color.ink,
    minHeight: 110,
    textAlignVertical: "top",
  },
  counter: { color: color.subtle, fontSize: 11, textAlign: "right", marginTop: 4 },
  error: { color: color.danger, marginTop: 8 },
  button: { backgroundColor: color.ink, borderRadius: 12, paddingVertical: 14, alignItems: "center", marginTop: 16 },
  buttonText: { color: color.onInk, fontWeight: "800" },
  ghost: { borderWidth: 1, borderColor: color.ink, borderRadius: 12, paddingVertical: 12, alignItems: "center", marginTop: 16 },
  ghostText: { color: color.brand, fontWeight: "700" },
});
