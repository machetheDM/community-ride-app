import React, { useCallback, useEffect, useState } from "react";
import { KeyboardAvoidingView, Linking, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { PageGround } from "@/components/brand/PageGround";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/request";
import { maskPhone } from "@/lib/phone";
import { API_URL } from "@/constants/api";
import { color, space, type } from "@/constants/theme";
import { Alert, Banner, Button, Card, ErrorState, ListGroup, ListRow, ScreenHeader, SkeletonList, TextField } from "@/components/ui";

/**
 * Deleting the account (ADR 0019). The server says what must be finished first, what goes and
 * what stays, so this screen, the web page and the privacy policy never differ. Only when
 * nothing is in the way does it send a code, and the code is what deletes the account.
 *
 * The same screen is in both apps: keep the two copies the same.
 */

interface DeletionInfo {
  blocks: { code: string; text: string }[];
  deleted: string[];
  kept: string[];
  later: string[];
}

export default function DeleteAccountScreen() {
  const router = useRouter();
  const { user, token, signOut } = useAuth();
  const [info, setInfo] = useState<DeletionInfo | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    // Null for a moment after a cold start, while the saved sign-in is read.
    if (!token) return;
    const res = await api<DeletionInfo>(token, "/api/account/deletion");
    setInfo(res.data);
    setFailed(res.ok ? null : res.error);
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const sendCode = async () => {
    setBusy(true);
    setError(null);
    const res = await api<{ code?: string }>(null, "/api/auth/request-otp", { method: "POST", body: { phone: user?.phone } });
    setBusy(false);
    if (!res.ok) return setError(res.error);
    // The code itself comes back only from a developer's machine.
    setCode(res.data?.code ?? "");
    setSent(true);
  };

  const remove = async () => {
    setBusy(true);
    setError(null);
    const res = await api(null, "/api/account/delete", { method: "POST", body: { phone: user?.phone, code, from: "app" } });
    setBusy(false);
    if (!res.ok) {
      setCode("");
      setError(res.error);
      // Something started since this screen opened: show it with the rest.
      if (res.status === 409) {
        setSent(false);
        await load();
      }
      return;
    }
    Alert.alert("Your account is deleted", "You can remove the app now. To use it again, sign in and start afresh.");
    await signOut();
  };

  const confirm = () => {
    Alert.alert("Delete your account?", "Your account and history cannot be brought back.", [
      { text: "Keep it", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => void remove() },
    ]);
  };

  return (
    <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
      <PageGround scene="homes" />
      <ScreenHeader title="Delete my account" onBack={() => router.back()} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
          {failed ? (
            <ErrorState message={failed} onRetry={() => void load()} />
          ) : !info ? (
            <SkeletonList rows={4} avatar={false} />
          ) : (
            <>
              {info.blocks.length > 0 ? (
                <>
                  <Text style={type.heading}>Finish this first</Text>
                  {info.blocks.map((b) => <Banner key={b.code} tone="warn" title={b.text} />)}
                  <Button title="Check again" onPress={() => void load()} testID="check-again" />
                  <Button title="Ask our team" variant="outline" onPress={() => router.push("/help" as never)} />
                </>
              ) : sent ? (
                <>
                  <Text style={type.heading}>Type the code to delete your account</Text>
                  <TextField
                    label={`The 6-digit code sent to ${maskPhone(user?.phone)}`}
                    value={code}
                    onChangeText={(t) => setCode(t.replace(/\D/g, ""))}
                    keyboardType="number-pad"
                    autoComplete="one-time-code"
                    maxLength={6}
                    error={error}
                    testID="delete-code"
                  />
                  <Button title="Delete my account" variant="danger" onPress={confirm} loading={busy} disabled={code.length !== 6} testID="delete-account" />
                  <Button title="Keep my account" onPress={() => router.back()} disabled={busy} />
                </>
              ) : (
                <>
                  <Text style={type.body}>
                    One account works in both Kasi Move apps, and this deletes it. It cannot be undone. We send a code to{" "}
                    {maskPhone(user?.phone)} first, to check that it is you.
                  </Text>
                  {error ? <Banner tone="danger" title={error} /> : null}
                  <Button title="Send me a code" onPress={() => void sendCode()} loading={busy} testID="delete-send-code" />
                </>
              )}
              <Points title="What is deleted at once" items={info.deleted} />
              <Points title="What stays" items={info.kept} />
              <Points title="What leaves a little later" items={info.later} />
              <View style={styles.wide}>
                <ListGroup>
                  <ListRow icon="shield-checkmark-outline" title="Privacy policy" onPress={() => void Linking.openURL(`${API_URL}/privacy`)} last />
                </ListGroup>
              </View>
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Points({ title, items }: { title: string; items: string[] }) {
  return (
    <Card tone="raised" style={styles.points}>
      <Text style={type.title}>{title}</Text>
      {items.map((item) => (
        <View key={item} style={styles.point}>
          <Text style={type.body}>{"\u2022"}</Text>
          <Text style={[type.body, { flex: 1 }]}>{item}.</Text>
        </View>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: color.surface },
  page: { padding: space.xl, gap: space.lg },
  /** ListGroup brings its own side margin. */
  wide: { marginHorizontal: -space.xl },
  points: { gap: space.sm },
  point: { flexDirection: "row", gap: space.sm },
});
