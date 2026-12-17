import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Alert } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useAuth } from "@/context/AuthContext";

import { color } from "@/constants/theme";
const MENU_ITEMS = [
  { icon: "bag-handle-outline", label: "Your orders", color: color.ink, route: "/(tabs)/orders" },
  { icon: "ticket-outline", label: "Event trips", color: color.ink, route: "/(tabs)/events" },
  { icon: "phone-portrait-outline", label: "Sign out on all devices", color: color.danger, route: undefined },
  { icon: "log-out-outline", label: "Sign Out", color: color.danger, route: undefined },
];

export default function ProfileScreen() {
  const router = useRouter();
  const { user, signOut, signOutEverywhere } = useAuth();

  const handleSignOut = () => {
    Alert.alert("Sign Out", "Are you sure you want to sign out?", [
      { text: "Cancel", style: "cancel" },
      { text: "Sign Out", style: "destructive", onPress: signOut },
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
    <SafeAreaView style={styles.container}>
      <ScrollView showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Text style={styles.title}>Profile</Text>
          </View>

        {/* Avatar */}
        <View style={styles.avatarSection}>
          <View style={styles.avatarCircle}>
            {user ? (
              <Text style={styles.avatarInitial}>{user.name.charAt(0).toUpperCase()}</Text>
            ) : (
              <Ionicons name="person" size={40} color={color.muted} />
            )}
          </View>
          <Text style={styles.userName}>{user?.name ?? "Guest User"}</Text>
          <Text style={styles.userPhone}>{user?.phone ?? "Not signed in"}</Text>
        </View>

        {/* Menu */}
        <View style={styles.menu}>
          {MENU_ITEMS.map((item) => (
            <TouchableOpacity
              key={item.label}
              style={styles.menuItem}
              activeOpacity={0.7}
              onPress={
                item.label === "Sign Out"
                  ? handleSignOut
                  : item.label === "Sign out on all devices"
                    ? confirmSignOutEverywhere
                    : item.route
                      ? () => router.push(item.route as never)
                      : undefined
              }
            >
              <View style={styles.menuIcon}>
                <Ionicons name={item.icon as never} size={20} color={item.color} />
              </View>
              <Text style={[styles.menuLabel, item.color === color.danger && { color: color.danger }]}>
                {item.label}
              </Text>
              <Ionicons name="chevron-forward" size={16} color={color.subtle} />
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.version}>Community Ride · in development</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: color.canvas },
  header: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: color.sunken,
  },
  title: { fontSize: 28, fontWeight: "800", letterSpacing: -0.5, color: color.ink },
  avatarInitial: { fontSize: 32, fontWeight: "800", color: color.brand },
  avatarSection: {
    alignItems: "center",
    paddingVertical: 28,
    paddingHorizontal: 20,
    gap: 8,
  },
  avatarCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: color.surface,
    borderWidth: 2,
    borderColor: color.line,
    alignItems: "center",
    justifyContent: "center",
  },
  userName: { fontSize: 18, fontWeight: "700", color: color.ink },
  userPhone: { fontSize: 13, color: color.muted },
  signInBtn: {
    marginTop: 4,
    backgroundColor: color.ink,
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 10,
  },
  signInText: { fontSize: 14, fontWeight: "700", color: color.onInk },
  menu: {
    marginHorizontal: 20,
    backgroundColor: color.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: color.line,
    overflow: "hidden",
  },
  menuItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: color.canvas,
  },
  menuIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  menuLabel: { flex: 1, fontSize: 15, color: color.ink, fontWeight: "500" },
  version: { textAlign: "center", color: color.subtle, fontSize: 12, marginTop: 24, marginBottom: 16 },
});
