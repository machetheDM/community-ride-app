import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Alert } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useAuth } from "@/context/AuthContext";

const MENU_ITEMS = [
  { icon: "bag-handle-outline", label: "Your orders", color: "#141414", route: "/(tabs)/orders" },
  { icon: "ticket-outline", label: "Event trips", color: "#141414", route: "/(tabs)/events" },
  { icon: "phone-portrait-outline", label: "Sign out on all devices", color: "#B42318", route: undefined },
  { icon: "log-out-outline", label: "Sign Out", color: "#B42318", route: undefined },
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
              <Ionicons name="person" size={40} color="#6E6F6C" />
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
              <Text style={[styles.menuLabel, item.color === "#B42318" && { color: "#B42318" }]}>
                {item.label}
              </Text>
              <Ionicons name="chevron-forward" size={16} color="#A9A9A4" />
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.version}>Community Ride · in development</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#FFFFFF" },
  header: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#ECEBE6",
  },
  title: { fontSize: 28, fontWeight: "800", letterSpacing: -0.5, color: "#141414" },
  avatarInitial: { fontSize: 32, fontWeight: "800", color: "#0B6B4B" },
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
    backgroundColor: "#F4F4F1",
    borderWidth: 2,
    borderColor: "#E4E3DE",
    alignItems: "center",
    justifyContent: "center",
  },
  userName: { fontSize: 18, fontWeight: "700", color: "#141414" },
  userPhone: { fontSize: 13, color: "#6E6F6C" },
  signInBtn: {
    marginTop: 4,
    backgroundColor: "#141414",
    paddingHorizontal: 24,
    paddingVertical: 10,
    borderRadius: 10,
  },
  signInText: { fontSize: 14, fontWeight: "700", color: "#FFFFFF" },
  menu: {
    marginHorizontal: 20,
    backgroundColor: "#F4F4F1",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#E4E3DE",
    overflow: "hidden",
  },
  menuItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: "#FFFFFF",
  },
  menuIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  menuLabel: { flex: 1, fontSize: 15, color: "#141414", fontWeight: "500" },
  version: { textAlign: "center", color: "#A9A9A4", fontSize: 12, marginTop: 24, marginBottom: 16 },
});
