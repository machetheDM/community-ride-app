import React, { useCallback, useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { OnGround, PageGround } from "@/components/brand/PageGround";
import { OwedMeter, type Owed } from "@/components/OwedMeter";
import { Alert, Badge, Button, ErrorState, Rise, SkeletonList, TextField } from "@/components/ui";
import { headline } from "@/constants/fonts";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/request";
import { DOCUMENT_LABELS, sastDateTime } from "@/lib/group-trips";

import { color, rands, shadow, space, type } from "@/constants/theme";

interface OperatorDocument {
  kind: string;
  referenceLast4: string;
  expiresOn: string | null;
  status: "PENDING" | "VERIFIED" | "REJECTED";
  note: string | null;
}

interface Documents {
  required: string[];
  missing: string[];
  documents: OperatorDocument[];
}

interface Statement extends Owed {
  entries: { id: string; kind: string; amount: number; sourceType: string; note: string | null; createdAt: string }[];
}

const PAID_KINDS = new Set(["FEE_PAID", "JOINING_FEE_PAID", "ADMIN_FEE_PAID"]);

/** How a statement row reads. Each ledger kind has its own words (backlog R6). */
function entryLabel(e: { kind: string; sourceType: string }): string {
  switch (e.kind) {
    case "FEE_DUE":
      return `Fee, ${e.sourceType.toLowerCase().replace("_", " ")}`;
    case "FEE_PAID":
      return "Paid";
    case "JOINING_FEE_DUE":
      return "Joining fee";
    case "JOINING_FEE_PAID":
      return "Joining fee paid";
    case "ADMIN_FEE_DUE":
      return "Administration fee";
    case "ADMIN_FEE_PAID":
      return "Administration fee paid";
    default:
      return "Correction";
  }
}

const STATUS = {
  PENDING: { label: "Being checked", tone: "warn" },
  VERIFIED: { label: "Checked", tone: "brand" },
  REJECTED: { label: "Not accepted", tone: "danger" },
} as const;

/**
 * An operator's documents and fees (docs/PLAN.md 3.7, 3.8).
 *
 * Documents: the number goes to the server once and comes back as its last four
 * characters; an admin checks it against the original, and a changed document
 * is checked again. Fees: every fee and payment, and what is owed, worked out
 * from them. Riders see only their fees.
 */
export default function OperatorScreen() {
  const { token, user } = useAuth();
  const isDriver = user?.role === "DRIVER";
  const [docs, setDocs] = useState<Documents | null>(null);
  const [statement, setStatement] = useState<Statement | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<string | null>(null);
  const [reference, setReference] = useState("");
  const [expires, setExpires] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const [d, s] = await Promise.all([
      isDriver ? api<Documents>(token, "/api/operators/me/documents") : Promise.resolve(null),
      api<Statement>(token, "/api/operators/me/statement"),
    ]);
    if (d?.ok && d.data) setDocs(d.data);
    if (s.ok && s.data) setStatement(s.data);
    setLoading(false);
  }, [token, isDriver]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async (kind: string) => {
    if (reference.trim().length < 4) {
      Alert.alert("Document number", "Type the number as it appears on the document.");
      return;
    }
    if (expires && !/^\d{4}-\d{2}-\d{2}$/.test(expires)) {
      Alert.alert("Expiry date", "Write it as 2027-03-31, or leave it empty.");
      return;
    }
    setSaving(true);
    const res = await api(token, "/api/operators/me/documents", {
      method: "POST",
      body: { kind, reference, ...(expires ? { expiresOn: expires } : {}) },
    });
    setSaving(false);
    if (!res.ok) {
      Alert.alert("Not sent", res.error ?? "Try again.");
      return;
    }
    setEditing(null);
    setReference("");
    setExpires("");
    Alert.alert("Sent for checking", "An admin will check it against the original. You can take event trips once all four are verified.");
    await load();
  };

  if (loading) return <View style={styles.container}><PageGround scene="homes" /><SkeletonList rows={4} avatar={false} /></View>;
  if (!statement && !docs) {
    return <View style={styles.container}><PageGround scene="homes" /><ErrorState message="We could not read your fees." onRetry={() => void load()} /></View>;
  }

  return (
    <OnGround scene="homes">
    <ScrollView style={styles.container} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
      {statement ? (
        <OwedMeter owed={statement.owed} limit={statement.limit} paused={statement.paused}>
          <Text style={styles.note}>
            {statement.paused ? "Settle it to take new work. " : ""}Pay by EFT or cash and give the reference to support.
          </Text>
          {statement.entries.slice(0, 15).map((e) => {
            const paid = PAID_KINDS.has(e.kind);
            return (
              <View key={e.id} style={styles.entry} accessible>
                <View style={styles.words}>
                  <Text style={styles.value}>{entryLabel(e)}</Text>
                  <Text style={type.label}>{sastDateTime(e.createdAt)}</Text>
                </View>
                <Text style={[styles.amount, paid && { color: color.brand }]}>{paid ? "−" : ""}{rands(e.amount)}</Text>
              </View>
            );
          })}
        </OwedMeter>
      ) : null}

      {isDriver && docs ? (
        <Rise index={3} style={styles.card}>
          <Text style={styles.cardTitle} accessibilityRole="header">Documents for event trips</Text>
          <Text style={styles.note}>An admin checks all four before you see event trips.</Text>
          {docs.required.map((kind) => {
            const doc = docs.documents.find((d) => d.kind === kind);
            const label = DOCUMENT_LABELS[kind] ?? kind;
            return (
              <View key={kind} style={styles.doc}>
                <View style={styles.docTop}>
                  <View style={styles.words}>
                    <Text style={styles.value}>{label}</Text>
                    <Text style={type.label}>
                      {doc ? `Ending ${doc.referenceLast4}${doc.expiresOn ? ` · expires ${doc.expiresOn.slice(0, 10)}` : ""}` : "Not sent"}
                    </Text>
                    {doc?.status === "REJECTED" && doc.note ? <Text style={styles.refused}>{doc.note}</Text> : null}
                  </View>
                  {doc ? <Badge label={STATUS[doc.status].label} tone={STATUS[doc.status].tone} /> : null}
                </View>
                {editing === kind ? (
                  <View style={styles.form}>
                    <TextField label="Document number" value={reference} onChangeText={setReference} autoCapitalize="characters" />
                    <TextField label="Expiry date" hint="If it has one" value={expires} onChangeText={setExpires} placeholder="2027-03-31" />
                    <Button title="Send for checking" onPress={() => void save(kind)} loading={saving} />
                  </View>
                ) : (
                  <Button
                    title={doc ? "Replace" : "Add"}
                    accessibilityLabel={`${doc ? "Replace" : "Add"} ${label}`}
                    variant="secondary"
                    size="md"
                    fullWidth={false}
                    // Each document starts empty: a number typed for one must not be sent for another.
                    onPress={() => { setReference(""); setExpires(""); setEditing(kind); }}
                  />
                )}
              </View>
            );
          })}
        </Rise>
      ) : null}
    </ScrollView>
    </OnGround>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  scroll: { padding: space.xl, paddingBottom: space.xxxl, gap: space.md },
  card: { backgroundColor: color.canvas, borderRadius: 28, padding: space.xl, ...shadow.card },
  cardTitle: { ...headline, fontSize: 20, lineHeight: 26, letterSpacing: -0.5, color: color.ink },
  note: { ...type.label, marginTop: space.sm, marginBottom: space.xs },
  words: { flex: 1 },
  value: { ...type.body, fontWeight: "600", color: color.ink },
  amount: { ...type.body, fontWeight: "700", color: color.ink, fontVariant: ["tabular-nums"] },
  entry: { flexDirection: "row", alignItems: "center", gap: space.md, paddingVertical: space.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  doc: { paddingVertical: space.lg, gap: space.md, alignItems: "flex-start", borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  docTop: { flexDirection: "row", alignItems: "center", gap: space.md, alignSelf: "stretch" },
  refused: { ...type.label, color: color.danger },
  form: { alignSelf: "stretch", gap: space.md },
});
