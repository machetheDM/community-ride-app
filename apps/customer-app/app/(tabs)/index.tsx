import React, { useState, useEffect, useCallback } from "react";
import {
  View, Text, StyleSheet, TouchableOpacity, ScrollView,
  RefreshControl, ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useAuth } from "@/context/AuthContext";
import { API_URL } from "@/constants/api";
import { authFetch } from "@/lib/session";
import { color, radius, space, type } from "@/constants/theme";

/** What the app does, in the order people use it: a ride first, then food, shops and events. */
const SERVICES = [
  { id: "ride", label: "Ride", icon: "car-outline", route: "/ride/book" },
  { id: "food", label: "Food", icon: "restaurant-outline", route: "/(tabs)/stores" },
  { id: "shops", label: "Shops", icon: "basket-outline", route: "/(tabs)/stores" },
  { id: "events", label: "Events", icon: "ticket-outline", route: "/(tabs)/events" },
] as const;

const RIDE_STATUS_LABEL: Record<string, string> = {
  REQUESTED: "Finding you a driver",
  ACCEPTED: "Your driver is on the way",
  DRIVER_ARRIVED: "Your driver is outside",
  IN_PROGRESS: "On your way",
};

interface ActiveRide {
  id: string;
  status: string;
  pickupAddress: string;
  dropoffAddress: string;
  fareEstimate: number;
  driver?: { user: { name: string } } | null;
}

interface StoreCard {
  id: string;
  name: string;
  isOpen: boolean;
  rating: number;
  deliveryFee: string;
  categories: { id: string; name: string }[];
}

export default function HomeScreen() {
  const router = useRouter();
  const { user, token } = useAuth();
  const [activeRide, setActiveRide] = useState<ActiveRide | null>(null);
  const [stores, setStores] = useState<StoreCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const [rideRes, storeRes] = await Promise.all([
        authFetch(`${API_URL}/api/rides?active=true`, {}),
        fetch(`${API_URL}/api/stores`),
      ]);
      const rideJson = await rideRes.json();
      setActiveRide((rideJson.data?.items ?? [])[0] ?? null);
      const storeJson = await storeRes.json();
      if (storeJson.success) setStores(storeJson.data);
    } catch {
      setActiveRide(null);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { load(); }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }, [load]);

  const firstName = user?.name?.split(" ")[0];

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loader}>
          <ActivityIndicator size="large" color={color.ink} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: space.xxl }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={color.ink} />}
      >
        <View style={styles.header}>
          <Text style={styles.wordmark}>Community Ride</Text>
          <TouchableOpacity
            style={styles.avatar}
            onPress={() => router.push("/(tabs)/profile" as never)}
            accessibilityLabel="Your profile"
          >
            <Text style={styles.avatarText}>{user?.name?.charAt(0).toUpperCase() ?? "?"}</Text>
          </TouchableOpacity>
        </View>

        <Text style={styles.hello}>{firstName ? `Hi ${firstName}, where to?` : "Where to?"}</Text>

        <TouchableOpacity
          style={styles.whereTo}
          onPress={() => router.push("/ride/book" as never)}
          activeOpacity={0.85}
          accessibilityRole="button"
        >
          <Ionicons name="search" size={20} color={color.ink} />
          <Text style={styles.whereToText}>Where to?</Text>
          <View style={styles.nowPill}>
            <Ionicons name="time-outline" size={14} color={color.ink} />
            <Text style={styles.nowText}>Now</Text>
          </View>
        </TouchableOpacity>

        <View style={styles.services}>
          {SERVICES.map((s) => (
            <TouchableOpacity
              key={s.id}
              style={styles.service}
              activeOpacity={0.8}
              onPress={() => router.push(s.route as never)}
            >
              <View style={styles.serviceTile}>
                <Ionicons name={s.icon as never} size={26} color={color.ink} />
              </View>
              <Text style={styles.serviceLabel}>{s.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {activeRide && (
          <TouchableOpacity
            style={styles.liveCard}
            activeOpacity={0.9}
            onPress={() => router.push({ pathname: "/ride/[id]", params: { id: activeRide.id } })}
          >
            <View style={styles.liveDot} />
            <View style={{ flex: 1 }}>
              <Text style={styles.liveTitle}>{RIDE_STATUS_LABEL[activeRide.status] ?? activeRide.status}</Text>
              <Text style={styles.liveSub} numberOfLines={1}>To {activeRide.dropoffAddress}</Text>
              {activeRide.driver && <Text style={styles.liveSub}>{activeRide.driver.user.name}</Text>}
            </View>
            <Ionicons name="chevron-forward" size={20} color={color.onInk} />
          </TouchableOpacity>
        )}

        <TouchableOpacity
          style={styles.eventsCard}
          activeOpacity={0.9}
          onPress={() => router.push("/(tabs)/events" as never)}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.eventsOverline}>Group trips</Text>
            <Text style={styles.eventsTitle}>Going to an event?</Text>
            <Text style={styles.eventsBody}>Share a minibus with others from your area. You say what you can pay a seat.</Text>
          </View>
          <View style={styles.eventsArrow}>
            <Ionicons name="arrow-forward" size={20} color={color.ink} />
          </View>
        </TouchableOpacity>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Order from nearby</Text>
          <TouchableOpacity onPress={() => router.push("/(tabs)/stores" as never)} hitSlop={8}>
            <Text style={styles.seeAll}>See all</Text>
          </TouchableOpacity>
        </View>

        {stores.length === 0 ? (
          <Text style={styles.emptyText}>No stores deliver here yet.</Text>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.storeRow}>
            {stores.slice(0, 8).map((s) => (
              <TouchableOpacity
                key={s.id}
                style={styles.storeCard}
                activeOpacity={0.85}
                onPress={() => router.push({ pathname: "/store/[id]", params: { id: s.id } })}
              >
                <View style={[styles.storeArt, !s.isOpen && styles.storeArtClosed]}>
                  <Text style={styles.storeInitial}>{s.name.charAt(0).toUpperCase()}</Text>
                  {!s.isOpen && (
                    <View style={styles.closedTag}><Text style={styles.closedTagText}>Closed</Text></View>
                  )}
                </View>
                <Text style={styles.storeName} numberOfLines={1}>{s.name}</Text>
                <Text style={styles.storeMeta} numberOfLines={1}>
                  {s.categories[0]?.name ?? "Store"} · R{Number(s.deliveryFee).toFixed(0)} delivery
                </Text>
                <View style={styles.ratingRow}>
                  <Ionicons name="star" size={12} color={color.ink} />
                  <Text style={styles.rating}>{Number(s.rating).toFixed(1)}</Text>
                </View>
              </TouchableOpacity>
            ))}
          </ScrollView>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: color.canvas },
  loader: { flex: 1, alignItems: "center", justifyContent: "center" },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: space.xl,
    paddingTop: space.md,
  },
  wordmark: { fontSize: 18, fontWeight: "800", letterSpacing: -0.4, color: color.ink },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: color.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { fontSize: 15, fontWeight: "700", color: color.ink },
  hello: { ...type.display, paddingHorizontal: space.xl, marginTop: space.xl },
  whereTo: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    backgroundColor: color.surface,
    marginHorizontal: space.xl,
    marginTop: space.lg,
    paddingLeft: space.lg,
    paddingRight: space.sm,
    height: 56,
    borderRadius: radius.pill,
  },
  whereToText: { flex: 1, fontSize: 18, fontWeight: "600", color: color.ink },
  nowPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: color.canvas,
    paddingHorizontal: space.md,
    height: 38,
    borderRadius: radius.pill,
  },
  nowText: { fontSize: 14, fontWeight: "600", color: color.ink },
  services: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: space.xl,
    marginTop: space.xxl,
  },
  service: { alignItems: "center", width: "23%" },
  serviceTile: {
    width: "100%",
    aspectRatio: 1.15,
    borderRadius: radius.md,
    backgroundColor: color.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  serviceLabel: { marginTop: space.sm, fontSize: 13, fontWeight: "600", color: color.ink },
  liveCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    backgroundColor: color.ink,
    marginHorizontal: space.xl,
    marginTop: space.xxl,
    padding: space.lg,
    borderRadius: radius.lg,
  },
  liveDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: color.live },
  liveTitle: { fontSize: 16, fontWeight: "700", color: color.onInk },
  liveSub: { fontSize: 13, color: color.onInkMuted, marginTop: 2 },
  eventsCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.lg,
    backgroundColor: color.brandSoft,
    marginHorizontal: space.xl,
    marginTop: space.xxl,
    padding: space.xl,
    borderRadius: radius.lg,
  },
  eventsOverline: { ...type.overline, color: color.brand },
  eventsTitle: { ...type.title, marginTop: space.xs },
  eventsBody: { ...type.body, marginTop: space.xs },
  eventsArrow: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: color.canvas,
    alignItems: "center",
    justifyContent: "center",
  },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
    paddingHorizontal: space.xl,
    marginTop: space.xxl,
    marginBottom: space.md,
  },
  sectionTitle: type.title,
  seeAll: { fontSize: 14, fontWeight: "600", color: color.ink, textDecorationLine: "underline" },
  emptyText: { ...type.body, paddingHorizontal: space.xl },
  storeRow: { paddingHorizontal: space.xl, gap: space.md },
  storeCard: { width: 168 },
  storeArt: {
    height: 104,
    borderRadius: radius.md,
    backgroundColor: color.sunken,
    alignItems: "center",
    justifyContent: "center",
  },
  storeArtClosed: { opacity: 0.55 },
  storeInitial: { fontSize: 40, fontWeight: "800", color: color.ink, letterSpacing: -1 },
  closedTag: {
    position: "absolute",
    left: space.sm,
    top: space.sm,
    backgroundColor: color.ink,
    paddingHorizontal: space.sm,
    paddingVertical: 2,
    borderRadius: radius.sm,
  },
  closedTagText: { fontSize: 11, fontWeight: "700", color: color.onInk },
  storeName: { marginTop: space.sm, fontSize: 15, fontWeight: "700", color: color.ink },
  storeMeta: { ...type.caption, marginTop: 2 },
  ratingRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 },
  rating: { fontSize: 12, fontWeight: "600", color: color.ink },
});
