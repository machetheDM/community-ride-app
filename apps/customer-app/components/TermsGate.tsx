import React, { useCallback, useEffect, useState } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter, useSegments } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { PageGround } from "@/components/brand/PageGround";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/request";
import { onTermsRequired } from "@/lib/session";
import { API_URL } from "@/constants/api";
import { BRAND } from "@/constants/brand";
import { color, radius, size, space, type } from "@/constants/theme";
import { Button, ListGroup, ListRow } from "@/components/ui";

/**
 * The terms of use, accepted once straight after signing in and again when they change (ADR 0021;
 * Google Play's user generated content policy). It covers the app until the person agrees, signs
 * out or deletes the account. "Later" is there only for someone who agreed to an earlier version,
 * so a job under way can be finished. The server holds the rule, not this screen: a request that
 * needs the terms is refused without them, and that refusal opens this again. The same file is in
 * both apps.
 */

interface Terms {
  version: string;
  draft: boolean;
  accepted: boolean;
  before: boolean;
}

const RULES = [
  { icon: "chatbubbles-outline", text: "No threats, insults, sexual messages or adverts, in the app or on a job." },
  { icon: "flag-outline", text: "You can report or block someone who does this. Our team reads every report." },
  { icon: "cash-outline", text: `Whoever does the job is paid directly. ${BRAND} never holds the money.` },
] as const;

/** Where someone may go without agreeing: to delete the account. */
const OPEN_WITHOUT = ["delete-account"];

export function TermsGate({ app }: { app: "customer" | "driver" }) {
  const { user, token, signOut } = useAuth();
  const router = useRouter();
  const at = useSegments()[0] as string | undefined;
  const [terms, setTerms] = useState<Terms | null>(null);
  const [later, setLater] = useState(false);
  const [ticked, setTicked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const signedIn = Boolean(token);

  const load = useCallback(async () => {
    const res = await api<Terms>(token, "/api/terms");
    // No signal: the app stays usable, and the server still refuses anything that needs the terms.
    if (res.ok && res.data) setTerms(res.data);
    // `token` is renewed every quarter of an hour; one read per sign-in is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn]);

  useEffect(() => {
    setTerms(null);
    setLater(false);
    setTicked(false);
    if (signedIn) void load();
  }, [signedIn, user?.id, load]);

  useEffect(() => onTermsRequired(() => { setLater(false); void load(); }), [load]);

  const agree = async () => {
    if (!terms) return;
    if (!ticked) return setError("Tick the box first.");
    setBusy(true);
    setError(null);
    const res = await api<Terms>(token, "/api/terms", { method: "POST", body: { version: terms.version, app } });
    setBusy(false);
    if (res.ok && res.data) return setTerms(res.data);
    setError(res.error);
    // The words changed while this was open: show the new version's tick box empty.
    if (res.status === 409) { setTicked(false); void load(); }
  };

  if (!signedIn || !terms || terms.accepted || later || at === "(auth)" || OPEN_WITHOUT.includes(at ?? "")) return null;

  return (
    <View style={styles.cover} accessibilityViewIsModal testID="terms-gate">
      <PageGround scene="homes" />
      <SafeAreaView style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.content}>
          <Text style={type.display} accessibilityRole="header">{terms.before ? "Our terms have changed" : "Before you start"}</Text>
          <Text style={[type.body, { color: color.muted }]}>
            {terms.before ? "Please read them again. You need to agree before you start anything new." : `${BRAND} works when people treat each other well.`}
          </Text>

          <View style={styles.rules}>
            {RULES.map((r) => (
              <View key={r.icon} style={styles.rule}>
                <Ionicons name={r.icon} size={22} color={color.brand} />
                <Text style={[type.body, { color: color.ink, flex: 1 }]}>{r.text}</Text>
              </View>
            ))}
          </View>

          <ListGroup style={{ marginHorizontal: 0 }}>
            <ListRow icon="document-text-outline" title="Read the terms of use" subtitle={terms.draft ? "Still a draft" : undefined} onPress={() => void Linking.openURL(`${API_URL}/terms`)} />
            <ListRow icon="shield-checkmark-outline" title="Read the privacy policy" onPress={() => void Linking.openURL(`${API_URL}/privacy`)} last />
          </ListGroup>

          <Pressable
            onPress={() => { setTicked((t) => !t); setError(null); }}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: ticked }}
            accessibilityLabel="I have read the terms of use and agree to them"
            style={styles.tick}
            testID="terms-tick"
          >
            <Ionicons name={ticked ? "checkbox" : "square-outline"} size={26} color={ticked ? color.brand : color.ink} />
            <Text style={[type.bodyStrong, { flex: 1 }]}>I have read the terms of use and agree to them</Text>
          </Pressable>
          {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}

          <Button title="Agree and continue" onPress={agree} loading={busy} testID="terms-agree" />
          {terms.before ? <Button title="Later" variant="secondary" onPress={() => setLater(true)} testID="terms-later" /> : null}
          <View style={styles.leave}>
            <Button title="Sign out" variant="ghost" size="md" fullWidth={false} onPress={() => void signOut()} />
            <Button title="Delete my account" variant="ghost" size="md" fullWidth={false} onPress={() => router.push("/delete-account" as never)} />
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { ...StyleSheet.absoluteFill, zIndex: 10, backgroundColor: color.surface },
  content: { padding: space.xl, paddingTop: space.xxl, gap: space.lg, flexGrow: 1 },
  rules: { backgroundColor: color.canvas, borderRadius: radius.xl, padding: space.xl, gap: space.lg },
  rule: { flexDirection: "row", gap: space.md, alignItems: "flex-start" },
  tick: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: size.touch },
  error: { ...type.body, color: color.danger },
  leave: { flexDirection: "row", justifyContent: "center", flexWrap: "wrap", gap: space.sm },
});
