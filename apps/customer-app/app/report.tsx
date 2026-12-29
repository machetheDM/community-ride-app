import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Linking, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { OnGround, PageGround } from "@/components/brand/PageGround";
import { useAuth } from "@/context/AuthContext";
import { api, sastDateTime } from "@/lib/request";
import {
  REASONS_ABOUT, REPORT_CATEGORIES, REPORT_NOTE_MAX, REPORT_NOTE_MIN,
  type JobKind, type MyReport, type ReportAbout, type ReportSide,
} from "@/lib/reports";

import { color, radius, shadow, space } from "@/constants/theme";
/**
 * Reporting the other person on a job (threat model PL-4 and MS-1, ADR 0021). Opened from an
 * event trip (`kind=trip`, with the side the caller is on), or from a ride, an order or a list
 * with who it is about; the server checks both again from the database. One report per person per
 * job: if one was sent, this screen says so instead of offering another. The person reported is
 * not told who reported them.
 *
 * A pharmacist's message (`messageId`) is about the customer's health: its words go to our team
 * only if they tick the box, which starts empty. The same file is in both apps.
 */

type Kind = JobKind | "trip";
const FIELD = { ride: "rideId", trip: "tripRequestId", order: "orderId", errand: "errandId" } as const;
const PATH = { ride: "rides", trip: "trip-requests", order: "orders", errand: "errands" } as const;
const BACK = { ride: "Back to the ride", trip: "Back to the trip", order: "Back to the order", errand: "Back" } as const;

export default function ReportScreen() {
  const params = useLocalSearchParams<{ kind: string; id: string; side?: string; about?: string; of?: string; person?: string; messageId?: string }>();
  const router = useRouter();
  const { token } = useAuth();
  const side: ReportSide = params.side === "OPERATOR" ? "OPERATOR" : "PASSENGER";
  const kind: Kind = params.kind && params.kind in PATH ? (params.kind as Kind) : "trip";
  const of = params.of && params.of in REASONS_ABOUT ? (params.of as ReportAbout) : null;
  const reasons = of ? REASONS_ABOUT[of] : REPORT_CATEGORIES[side];
  const aboutMessage = Boolean(params.messageId);
  const [existing, setExisting] = useState<MyReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState<string | null>(params.messageId ? "OFFENSIVE_MESSAGE" : null);
  const [share, setShare] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return; // the saved sign-in is still being read
    const res = await api<MyReport[]>(token, "/api/reports/mine");
    if (res.ok && res.data) {
      setExisting(res.data.find((r) => r[FIELD[kind]] === params.id && (kind === "trip" || kind === "ride" || r.about === of)) ?? null);
    }
    setLoading(false);
  }, [token, kind, of, params.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const send = async () => {
    if (!category) return setError("Choose what happened.");
    if (note.trim().length < REPORT_NOTE_MIN) return setError("Say in a sentence what happened.");
    setBusy(true);
    setError(null);
    const res = await api<MyReport>(token, `/api/${PATH[kind]}/${params.id}/report`, {
      method: "POST",
      body: {
        category,
        note: note.trim(),
        ...(params.person ? { about: params.person } : {}),
        ...(params.messageId ? { messageId: params.messageId, shareMessage: share } : {}),
      },
    });
    setBusy(false);
    if (res.ok && res.data) setExisting(res.data);
    else setError(res.error ?? "Try again.");
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <PageGround scene="homes" />
        <ActivityIndicator color={color.brand} />
      </View>
    );
  }

  return (
    <OnGround scene="homes">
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
          <Text style={styles.cardTitle}>You sent a report</Text>
          <Text style={styles.muted}>
            Sent {sastDateTime(existing.createdAt)}.{" "}
            {existing.status === "REVIEWED" && existing.reviewedAt
              ? `Our team reviewed it on ${sastDateTime(existing.reviewedAt)}.`
              : "Our team will review it and may contact you."}
          </Text>
          <Text style={[styles.muted, { marginTop: 8 }]}>
            The person you reported is not told who sent it.
          </Text>
          <TouchableOpacity style={styles.ghost} onPress={() => router.back()}>
            <Text style={styles.ghostText}>{BACK[kind]}</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <>
          <Text style={styles.title}>Report {params.about || (side === "PASSENGER" ? "the operator" : "this passenger")}</Text>
          <Text style={styles.muted}>Our team reads every report. They are not told who sent it.</Text>

          <Text style={styles.label}>What happened</Text>
          {reasons.map((c) => (
            <TouchableOpacity
              key={c.value}
              style={[styles.option, category === c.value && styles.optionOn]}
              onPress={() => { setCategory(c.value); setError(null); }}
              accessibilityRole="radio"
              accessibilityState={{ selected: category === c.value }}
            >
              <Ionicons name={category === c.value ? "radio-button-on" : "radio-button-off"} size={18} color={color.brand} />
              <Text style={styles.optionText}>{c.label}</Text>
            </TouchableOpacity>
          ))}

          {of && of !== "PHARMACY" && category === "OFFENSIVE_MESSAGE" ? (
            <Text style={styles.muted}>Our team also gets what they wrote to you on this job.</Text>
          ) : null}
          {of === "PHARMACY" && !aboutMessage && category === "OFFENSIVE_MESSAGE" ? (
            <Text style={styles.muted}>To report one message, go back and tap Report under it.</Text>
          ) : null}
          {aboutMessage ? (
            <TouchableOpacity
              style={[styles.option, { marginTop: space.md, alignItems: "flex-start" }]}
              onPress={() => setShare((s) => !s)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: share }}
              testID="share-message"
            >
              <Ionicons name={share ? "checkbox" : "square-outline"} size={22} color={share ? color.brand : color.ink} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.optionText, { fontWeight: "700", flex: 0 }]}>Send this message to our team</Text>
                <Text style={styles.muted}>
                  It may say something about your health, so it is your choice. Without it our team sees only when it was written.
                </Text>
              </View>
            </TouchableOpacity>
          ) : null}

          <Text style={styles.label}>In a few words</Text>
          {of === "PHARMACY" ? <Text style={[styles.muted, { marginTop: 0, marginBottom: 8 }]}>You do not need to say what the medicine was.</Text> : null}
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
    </OnGround>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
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
