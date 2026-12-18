import { View, Text, StyleSheet, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useAuth } from "@/context/AuthContext";
import { color, radius, space, type } from "@/constants/theme";
import { Alert, ListRow, PageTitle } from "@/components/ui";

/** "+27830000004" as people write it: "083 000 0004". */
function localNumber(phone?: string | null): string {
  if (!phone) return "";
  const d = phone.replace(/^\+27/, "0");
  return d.length === 10 ? `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}` : phone;
}

export default function ProfileScreen() {
  const router = useRouter();
  const { user, signOut, signOutEverywhere } = useAuth();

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
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: space.xxxl }}>
        <PageTitle title="Profile" />

        <View style={styles.who}>
          <View style={styles.avatar}>
            <Text style={styles.avatarInitial}>{user?.name.charAt(0).toUpperCase() ?? "?"}</Text>
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={type.title}>{user?.name ?? "Signed out"}</Text>
            <Text style={[type.body, { color: color.muted }]}>{localNumber(user?.phone)}</Text>
          </View>
        </View>

        <Text style={styles.group}>Your activity</Text>
        <View style={styles.card}>
          <ListRow icon="bag-handle-outline" title="Your orders" subtitle="Food and shopping, past and on the way" onPress={() => router.push("/(tabs)/orders" as never)} />
          <ListRow icon="ticket-outline" title="Event trips" subtitle="Seats you asked for on group trips" onPress={() => router.push("/(tabs)/events" as never)} last />
        </View>

        <Text style={styles.group}>Help</Text>
        <View style={styles.card}>
          <ListRow icon="chatbubble-ellipses-outline" title="Help" subtitle="Answers from our team, or ask a person" onPress={() => router.push("/help" as never)} last />
        </View>

        <Text style={styles.group}>Account</Text>
        <View style={styles.card}>
          <ListRow icon="log-out-outline" title="Sign out" subtitle="On this phone only" onPress={handleSignOut} />
          <ListRow
            icon="phone-portrait-outline"
            title="Sign out on all devices"
            subtitle="If your phone was lost or stolen"
            onPress={confirmSignOutEverywhere}
            destructive
            last
          />
        </View>

        <Text style={styles.version}>Community Ride · in development · payments are cash only</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: color.canvas },
  who: { flexDirection: "row", alignItems: "center", gap: space.lg, paddingHorizontal: space.xl, paddingVertical: space.lg },
  avatar: {
    width: 64, height: 64, borderRadius: 32, backgroundColor: color.ink,
    alignItems: "center", justifyContent: "center",
  },
  avatarInitial: { fontSize: 26, fontWeight: "800", color: color.onInk },
  group: { ...type.overline, paddingHorizontal: space.xl, marginTop: space.xl, marginBottom: space.sm },
  card: {
    marginHorizontal: space.xl, borderRadius: radius.lg, borderWidth: 1, borderColor: color.line, overflow: "hidden",
  },
  version: { ...type.caption, textAlign: "center", marginTop: space.xxl },
});
