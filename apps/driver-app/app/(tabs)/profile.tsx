import React from "react";
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from "react-native";
import { Alert } from "@/components/ui";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "@/context/AuthContext";
import { useRouter } from "expo-router";

import { color } from "@/constants/theme";
export default function DriverProfileScreen() {
  const { user, signOut, signOutEverywhere } = useAuth();
  const router = useRouter();

  const confirmSignOut = () => {
    Alert.alert("Sign out?", "You'll need to verify your number again to sign back in.", [
      { text: "Cancel", style: "cancel" },
      { text: "Sign Out", style: "destructive", onPress: () => signOut() },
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

  const menuItems = [
    { icon: "document-text-outline", label: "Documents and fees", color: color.ink, onPress: () => router.push("/operator" as never) },
    { icon: "phone-portrait-outline", label: "Sign out on all devices", color: color.danger, onPress: confirmSignOutEverywhere },
    { icon: "log-out-outline", label: "Sign out", color: color.danger, onPress: confirmSignOut },
  ];

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Text style={styles.title}>My Profile</Text>
        </View>

        <View style={styles.avatarSection}>
          <View style={styles.avatarCircle}>
            <Text style={styles.avatarInitial}>{user?.name?.charAt(0).toUpperCase() ?? "D"}</Text>
          </View>
          <Text style={styles.userName}>{user?.name ?? "Driver Account"}</Text>
          <Text style={styles.userPhone}>{user?.phone ?? "Not signed in"}</Text>
          <View style={styles.roleBadge}>
            <Ionicons name="car-sport" size={12} color={color.brand} />
            <Text style={styles.roleText}>Driver Partner</Text>
          </View>
        </View>

        {/* Menu */}
        <View style={styles.menu}>
          {menuItems.map((item) => (
            <TouchableOpacity key={item.label} style={styles.menuItem} activeOpacity={0.7} onPress={item.onPress}>
              <View style={styles.menuIcon}>
                <Ionicons name={item.icon as never} size={20} color={item.color} />
              </View>
              <Text style={styles.menuLabel}>{item.label}</Text>
              <Ionicons name="chevron-forward" size={16} color={color.subtle} />
            </TouchableOpacity>
          ))}
        </View>
        <Text style={styles.version}>Community Ride for operators · in development</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: color.canvas },
  header: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: color.sunken },
  title: { fontSize: 28, fontWeight: "800", letterSpacing: -0.5, color: color.ink },
  avatarSection: { alignItems: "center", paddingVertical: 24, gap: 8 },
  avatarCircle: {
    width: 80, height: 80, borderRadius: 40, backgroundColor: color.brandSoft,
    borderWidth: 2, borderColor: color.brandSoft, alignItems: "center", justifyContent: "center",
  },
  avatarInitial: { fontSize: 32, fontWeight: "800", color: color.brand },
  userName: { fontSize: 18, fontWeight: "700", color: color.ink },
  userPhone: { fontSize: 13, color: color.muted },
  roleBadge: {
    flexDirection: "row", alignItems: "center", gap: 6, marginTop: 6,
    backgroundColor: color.brandSoft, borderWidth: 1, borderColor: color.brandSoft,
    paddingHorizontal: 12, paddingVertical: 5, borderRadius: 20,
  },
  roleText: { fontSize: 12, fontWeight: "700", color: color.brand },
  menu: { marginHorizontal: 20, backgroundColor: color.surface, borderRadius: 14, borderWidth: 1, borderColor: color.line, overflow: "hidden" },
  menuItem: {
    flexDirection: "row", alignItems: "center", gap: 14,
    paddingHorizontal: 16, paddingVertical: 14,
    borderBottomWidth: 1, borderBottomColor: color.canvas,
  },
  menuIcon: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  menuLabel: { flex: 1, fontSize: 15, color: color.ink, fontWeight: "500" },
  version: { textAlign: "center", color: color.subtle, fontSize: 12, marginTop: 24, marginBottom: 16 },
});
