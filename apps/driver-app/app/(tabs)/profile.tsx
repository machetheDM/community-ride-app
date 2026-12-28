import React from "react";
import { Linking, View, Text, StyleSheet, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "@/context/AuthContext";
import { useRouter } from "expo-router";
import { API_URL } from "@/constants/api";
import { color, radius, space, type } from "@/constants/theme";
import { AREA, BRAND, DRIVER_APP_NAME, SHOPPER_SERVICE } from "@/constants/brand";
import { Alert, Badge, ListRow, PageTitle, ListGroup } from "@/components/ui";
import { maskPhone } from "@/lib/phone";
import { useTabBarSpace } from "@/components/TabBar";
import { headline } from "@/constants/fonts";

export default function DriverProfileScreen() {
  const { user, signOut, signOutEverywhere } = useAuth();
  const router = useRouter();
  const isRider = user?.role === "RIDER";
  const tabBar = useTabBarSpace();

  const confirmSignOut = () => {
    Alert.alert("Sign out?", "You'll need to verify your number again to sign back in.", [
      { text: "Cancel", style: "cancel" },
      { text: "Sign out", style: "destructive", onPress: () => signOut() },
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
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: tabBar }}>
        <PageTitle title="Profile" titleStyle={headline} />

        <View style={styles.who}>
          <View style={styles.avatar}>
            <Text style={styles.avatarInitial}>{user?.name?.charAt(0).toUpperCase() ?? "?"}</Text>
          </View>
          <View style={{ flex: 1, gap: space.xs }}>
            <Text style={type.title}>{user?.name ?? "Signed out"}</Text>
            <Text style={[type.body, { color: color.muted }]}>{maskPhone(user?.phone)}</Text>
            {/* The role the server gave this account; a rider was labelled "Driver Partner". */}
            <Badge label={isRider ? "Scooter rider" : "Driver"} tone="brand" dot />
          </View>
        </View>

        <Text style={styles.group}>Work</Text>
        <ListGroup>
          <ListRow
            icon="document-text-outline"
            title="Documents and fees"
            subtitle={`Your papers, and what you owe ${BRAND}`}
            onPress={() => router.push("/operator" as never)}
            last={user?.role !== "ERRAND_AGENT"}
          />
          {/* Errand Agents buy customers' lists (R9, ADR 0017). */}
          {user?.role === "ERRAND_AGENT" ? (
            <ListRow icon="basket-outline" title={SHOPPER_SERVICE} subtitle="Shopping lists, your bank account" onPress={() => router.push("/shopper" as never)} last />
          ) : null}
        </ListGroup>

        <Text style={styles.group}>Help</Text>
        <ListGroup>
          <ListRow icon="chatbubble-ellipses-outline" title="Help" subtitle="Answers from our team, or ask a person" onPress={() => router.push("/help" as never)} last />
        </ListGroup>

        <Text style={styles.group}>Account</Text>
        <ListGroup>
          <ListRow icon="log-out-outline" title="Sign out" subtitle="On this phone only" onPress={confirmSignOut} />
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
        <Text style={styles.version}>{`${DRIVER_APP_NAME} · ${AREA}\nIn development`}</Text>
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
});
