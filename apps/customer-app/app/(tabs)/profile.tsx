import { useCallback, useEffect, useState } from "react";
import { Linking, View, Text, StyleSheet, ScrollView, Switch } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useAuth } from "@/context/AuthContext";
import { API_URL } from "@/constants/api";
import { color, radius, space, type } from "@/constants/theme";
import { BRAND_WITH_AREA } from "@/constants/brand";
import { useTabBarSpace } from "@/components/TabBar";
import { headline } from "@/constants/fonts";
import { Alert, ListRow, PageTitle, ListGroup } from "@/components/ui";
import { api } from "@/lib/request";
import { maskPhone } from "@/lib/phone";


export default function ProfileScreen() {
  const router = useRouter();
  const bottom = useTabBarSpace();
  const { user, token, signOut, signOutEverywhere } = useAuth();
  // Marketing consent (POPIA s69): off until the customer turns it on (backlog R5).
  // Null while it loads, so the switch never shows a guess.
  const [consent, setConsent] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!token) return;
    api<{ marketingConsent: boolean }>(token, "/api/users/marketing-consent").then((r) => {
      if (r.ok && r.data) setConsent(r.data.marketingConsent);
    });
  }, [token]);

  const changeConsent = useCallback(
    async (on: boolean) => {
      setSaving(true);
      const r = await api<{ marketingConsent: boolean }>(token, "/api/users/marketing-consent", {
        method: "PUT",
        body: { marketingConsent: on },
      });
      setSaving(false);
      if (r.ok && r.data) setConsent(r.data.marketingConsent);
      else Alert.alert("Could not save that", r.error ?? "Try again.");
    },
    [token]
  );

  const handleSignOut = () => {
    Alert.alert("Sign out?", "You will need a code sent to your number to sign in again.", [
      { text: "Cancel", style: "cancel" },
      { text: "Sign out", style: "destructive", onPress: signOut },
    ]);
  };

  // For a lost or stolen phone: ends every sign-in, here and on other devices (ADR 0010).
  const confirmSignOutEverywhere = () => {
    Alert.alert("Sign out on all devices?", "Every phone signed in to this account will need to verify the number again.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Sign out everywhere",
        style: "destructive",
        onPress: async () => {
          if (!(await signOutEverywhere())) {
            Alert.alert("Could not sign out everywhere", "Check your signal and try again. You are still signed in.");
          }
        },
      },
    ]);
  };

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: bottom }}>
        <PageTitle title="Profile" titleStyle={headline} />

        <View style={styles.who}>
          <View style={styles.avatar}>
            <Text style={styles.avatarInitial}>{user?.name.charAt(0).toUpperCase() ?? "?"}</Text>
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={type.title}>{user?.name ?? "Signed out"}</Text>
            <Text style={[type.body, { color: color.muted }]}>{maskPhone(user?.phone)}</Text>
          </View>
        </View>

        <Text style={styles.group}>Your activity</Text>
        <ListGroup>
          <ListRow icon="bag-handle-outline" title="Your orders" subtitle="Food and shopping, past and on the way" onPress={() => router.push("/(tabs)/orders" as never)} />
          <ListRow icon="ticket-outline" title="Event trips" subtitle="Seats you asked for on group trips" onPress={() => router.push("/(tabs)/events" as never)} last />
        </ListGroup>

        <Text style={styles.group}>Help</Text>
        <ListGroup>
          <ListRow icon="chatbubble-ellipses-outline" title="Help" subtitle="Answers from our team, or ask a person" onPress={() => router.push("/help" as never)} last />
        </ListGroup>
        <Text style={styles.group}>Reminders and suggestions</Text>
        <ListGroup>
          <ListRow
            icon="notifications-outline"
            iconTone={consent ? "brand" : "neutral"}
            title="Reminders and suggestions"
            subtitle="A reminder when you usually order, and suggestions from your own orders and rides"
            right={
              <Switch
                value={consent === true}
                onValueChange={changeConsent}
                disabled={consent === null || saving}
                trackColor={{ false: color.lineStrong, true: color.brand }}
                thumbColor={color.canvas}
                accessibilityLabel="Reminders and suggestions"
                testID="marketing-consent"
              />
            }
            last
          />
        </ListGroup>
        <Text style={styles.note}>
          Off unless you turn it on. At most one reminder a day, never between 20:00 and 06:00. These are simple
          rules over your history, not AI. Messages about a ride or order you asked for still come either way.
        </Text>

        <Text style={styles.group}>Account</Text>
        <ListGroup>
          <ListRow icon="log-out-outline" title="Sign out" subtitle="On this phone only" onPress={handleSignOut} />
          <ListRow
            icon="phone-portrait-outline"
            title="Sign out on all devices"
            subtitle="If your phone was lost or stolen"
            onPress={confirmSignOutEverywhere}
            destructive
          />
          <ListRow icon="ban-outline" title="Blocked people" subtitle="See who you blocked, and undo it" onPress={() => router.push("/blocked" as never)} testID="open-blocked" />
          <ListRow icon="document-text-outline" title="Terms of use" subtitle="What you agreed to, and what is not allowed" onPress={() => void Linking.openURL(`${API_URL}/terms`)} />
          <ListRow icon="shield-checkmark-outline" title="Privacy policy" subtitle="What we keep, and who sees it" onPress={() => void Linking.openURL(`${API_URL}/privacy`)} />
          <ListRow
            icon="trash-outline"
            title="Delete my account"
            subtitle="Your account and your information, for good"
            onPress={() => router.push("/delete-account" as never)}
            destructive
            last
            testID="open-delete-account"
          />
        </ListGroup>

        <Text style={styles.version}>{`${BRAND_WITH_AREA}\nIn development · payments are cash only`}</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: color.surface },
  who: { flexDirection: "row", alignItems: "center", gap: space.lg, paddingHorizontal: space.xl, paddingVertical: space.lg },
  avatar: {
    width: 64, height: 64, borderRadius: 32, backgroundColor: color.ink,
    alignItems: "center", justifyContent: "center",
  },
  avatarInitial: { fontSize: 26, fontWeight: "800", color: color.onInk },
  group: { ...type.overline, paddingHorizontal: space.xl, marginTop: space.xl, marginBottom: space.sm },
  version: { ...type.caption, textAlign: "center", marginTop: space.xxl },
  note: { ...type.caption, paddingHorizontal: space.xl, marginTop: space.sm },
});
