import React, { useState, useEffect, useCallback } from "react";
import { View, Text, StyleSheet, Pressable, ScrollView, RefreshControl } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useAuth } from "@/context/AuthContext";
import { API_URL } from "@/constants/api";
import { authFetch } from "@/lib/session";
import { color, radius, shadow, size, space, type } from "@/constants/theme";
import { BRAND } from "@/constants/brand";
import { Badge, Banner, Card, PulseDot, Rise, SectionHeader, Skeleton, SlideUp, VehicleArt } from "@/components/ui";
import { Suggestions } from "@/components/Suggestions";

/** What the app does, in the order people use it: a ride first, then food, shops and events. */
const SERVICES = [
  { id: "ride", label: "Ride", hint: "Book a car now", icon: "car-sport", route: "/ride/book" },
  { id: "food", label: "Food", hint: "Order a meal", icon: "restaurant", route: "/(tabs)/stores" },
  { id: "shops", label: "Shops", hint: "Groceries and more", icon: "basket", route: "/(tabs)/stores" },
  { id: "events", label: "Events", hint: "Group trips", icon: "ticket", route: "/(tabs)/events" },
] as const;

/** The drawn vehicle on a tile (round 3): a car for rides, a scooter for food, a minibus for events. */
const TILE_ART: Partial<Record<(typeof SERVICES)[number]["id"], "SEDAN" | "SCOOTER" | "MINIBUS">> = {
  ride: "SEDAN",
  food: "SCOOTER",
  events: "MINIBUS",
};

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
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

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
      setFailed(false);
    } catch {
      setActiveRide(null);
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => { load(); }, [load]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    setRefreshKey((k) => k + 1);
    await load();
    setRefreshing(false);
  }, [load]);

  const firstName = user?.name?.split(" ")[0];

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: space.xxxl }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={color.ink} />}
      >
        <View style={styles.header}>
          <Text style={styles.wordmark}>{BRAND}</Text>
          <Pressable
            style={styles.avatar}
            onPress={() => router.push("/(tabs)/profile" as never)}
            accessibilityRole="button"
            accessibilityLabel="Your profile"
          >
            <Text style={styles.avatarText}>{user?.name?.charAt(0).toUpperCase() ?? "?"}</Text>
          </Pressable>
        </View>

        <Rise index={0}>
        <Text style={styles.hello} accessibilityRole="header">
          {firstName ? `Hi ${firstName},\nwhere to?` : "Where to?"}
        </Text>
        </Rise>

        <Rise index={1}>
        <Pressable
          style={({ pressed }) => [styles.whereTo, pressed && { backgroundColor: color.sunken }]}
          onPress={() => router.push("/ride/book" as never)}
          accessibilityRole="button"
          accessibilityLabel="Where to? Book a ride"
        >
          <View style={styles.whereToIcon}>
            <Ionicons name="search" size={18} color={color.onInk} />
          </View>
          <Text style={styles.whereToText}>Where to?</Text>
          <Ionicons name="arrow-forward" size={20} color={color.ink} />
        </Pressable>
        </Rise>

        {failed ? (
          <Banner
            tone="danger"
            title={`Could not reach ${BRAND}`}
            body="Pull down to try again."
            style={styles.banner}
          />
        ) : null}

        {activeRide && (
          <SlideUp>
            <Card
              tone="ink"
              style={styles.liveCard}
              onPress={() => router.push({ pathname: "/ride/[id]", params: { id: activeRide.id } })}
              accessibilityLabel={`${RIDE_STATUS_LABEL[activeRide.status] ?? activeRide.status}. Open your ride.`}
            >
              <PulseDot tone="live" />
              <View style={{ flex: 1 }}>
                <Text style={styles.liveTitle}>{RIDE_STATUS_LABEL[activeRide.status] ?? activeRide.status}</Text>
                <Text style={styles.liveSub} numberOfLines={1}>To {activeRide.dropoffAddress}</Text>
                {activeRide.driver && <Text style={styles.liveSub}>{activeRide.driver.user.name}</Text>}
              </View>
              <Ionicons name="chevron-forward" size={20} color={color.onInk} />
            </Card>
          </SlideUp>
        )}

        <Rise index={2} style={styles.services}>
          {SERVICES.map((s) => (
            <Pressable
              key={s.id}
              style={({ pressed }) => [styles.service, pressed && styles.servicePressed]}
              onPress={() => router.push(s.route as never)}
              accessibilityRole="button"
              accessibilityLabel={`${s.label}. ${s.hint}`}
            >
              {TILE_ART[s.id] ? (
                <View style={styles.serviceArtBox}>
                  <VehicleArt type={TILE_ART[s.id] as string} size={72} style={styles.serviceArt} />
                </View>
              ) : (
                <View style={styles.serviceIcon}>
                  <Ionicons name={s.icon as never} size={22} color={color.ink} />
                </View>
              )}
              <View>
                <Text style={styles.serviceLabel}>{s.label}</Text>
                <Text style={styles.serviceHint} numberOfLines={1}>{s.hint}</Text>
              </View>
            </Pressable>
          ))}
        </Rise>

        <Rise index={3}>
        <Card tone="brand" style={styles.eventsCard} onPress={() => router.push("/(tabs)/events" as never)}>
          <View style={{ flex: 1 }}>
            <Text style={styles.eventsOverline}>Group trips</Text>
            <Text style={styles.eventsTitle}>Going to an event?</Text>
            <Text style={styles.eventsBody}>Share a minibus with people from your area. You say what you can pay for a seat.</Text>
          </View>
          <View style={styles.eventsArrow}>
            <Ionicons name="arrow-forward" size={20} color={color.onInk} />
          </View>
        </Card>
        </Rise>

        <Suggestions token={token} refreshKey={refreshKey} />

        <SectionHeader title="Order from nearby" action="See all" onAction={() => router.push("/(tabs)/stores" as never)} />

        {loading ? (
          <View style={styles.storeRow}>
            {[0, 1].map((i) => (
              <View key={i} style={styles.storeCard}>
                <Skeleton height={112} rounded={radius.lg} />
                <Skeleton width="70%" height={14} style={{ marginTop: space.md }} />
                <Skeleton width="50%" height={12} style={{ marginTop: space.sm }} />
              </View>
            ))}
          </View>
        ) : stores.length === 0 ? (
          <Text style={styles.emptyText}>No stores deliver here yet. When a store near you joins, it shows up here.</Text>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.storeRow}>
            {stores.slice(0, 8).map((s) => (
              <Pressable
                key={s.id}
                style={({ pressed }) => [styles.storeCard, pressed && { opacity: 0.85 }]}
                onPress={() => router.push({ pathname: "/store/[id]", params: { id: s.id } })}
                accessibilityRole="button"
                accessibilityLabel={`${s.name}, ${s.isOpen ? "open" : "closed"}, rated ${Number(s.rating).toFixed(1)}`}
              >
                <View style={[styles.storeArt, !s.isOpen && styles.storeArtClosed]}>
                  <Text style={styles.storeInitial}>{s.name.charAt(0).toUpperCase()}</Text>
                  {!s.isOpen && <View style={styles.closedTag}><Badge label="Closed" tone="ink" /></View>}
                </View>
                <Text style={styles.storeName} numberOfLines={1}>{s.name}</Text>
                <View style={styles.storeMetaRow}>
                  <Ionicons name="star" size={12} color={color.ink} />
                  <Text style={styles.storeMeta} numberOfLines={1}>
                    {Number(s.rating).toFixed(1)} · {s.categories[0]?.name ?? "Store"} · R{Number(s.deliveryFee).toFixed(0)} delivery
                  </Text>
                </View>
              </Pressable>
            ))}
          </ScrollView>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: color.surface },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: space.xl,
    paddingTop: space.sm,
  },
  wordmark: { fontSize: 17, fontWeight: "800", letterSpacing: -0.4, color: color.ink },
  avatar: {
    width: size.touch,
    height: size.touch,
    borderRadius: size.touch / 2,
    backgroundColor: color.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { fontSize: 16, fontWeight: "800", color: color.onInk },
  hello: { ...type.display, paddingHorizontal: space.xl, marginTop: space.lg },
  whereTo: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    backgroundColor: color.canvas,
    marginHorizontal: space.xl,
    marginTop: space.xl,
    paddingHorizontal: space.sm,
    paddingRight: space.lg,
    height: 64,
    borderRadius: radius.pill,
    ...shadow.card,
  },
  whereToIcon: {
    width: size.touch + 4,
    height: size.touch + 4,
    borderRadius: radius.pill,
    backgroundColor: color.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  whereToText: { flex: 1, fontSize: 18, fontWeight: "700", color: color.ink },
  banner: { marginHorizontal: space.xl, marginTop: space.lg },
  liveCard: { flexDirection: "row", alignItems: "center", gap: space.md, marginHorizontal: space.xl, marginTop: space.lg },
  liveTitle: { fontSize: 16, fontWeight: "700", color: color.onInk },
  liveSub: { fontSize: 13, color: color.onInkMuted, marginTop: 2 },
  services: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: space.md,
    paddingHorizontal: space.xl,
    marginTop: space.xl,
  },
  service: {
    flexBasis: "47%",
    flexGrow: 1,
    gap: space.md,
    padding: space.lg,
    minHeight: 120,
    borderRadius: radius.xl,
    backgroundColor: color.canvas,
    justifyContent: "space-between",
    ...shadow.card,
  },
  servicePressed: { backgroundColor: color.sunken, transform: [{ scale: 0.98 }] },
  serviceArtBox: { width: 76, height: 48, alignItems: "center", justifyContent: "center", alignSelf: "flex-start" },
  serviceArt: { transform: [{ rotate: "75deg" }] },
  serviceIcon: {
    width: size.touch,
    height: size.touch,
    borderRadius: size.touch / 2,
    backgroundColor: color.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  serviceLabel: { fontSize: 16, fontWeight: "800", color: color.ink },
  serviceHint: { ...type.caption, marginTop: 2 },
  eventsCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.lg,
    marginHorizontal: space.xl,
    marginTop: space.lg,
    padding: space.xl,
    borderRadius: radius.xl,
  },
  eventsOverline: { ...type.overline, color: color.brand },
  eventsTitle: { ...type.title, marginTop: space.xs },
  eventsBody: { ...type.body, marginTop: space.xs },
  eventsArrow: {
    width: size.touch,
    height: size.touch,
    borderRadius: size.touch / 2,
    backgroundColor: color.brand,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyText: { ...type.body, color: color.muted, paddingHorizontal: space.xl },
  storeRow: { flexDirection: "row", paddingHorizontal: space.xl, gap: space.md },
  storeCard: { width: 176 },
  storeArt: {
    height: 112,
    borderRadius: radius.xl,
    backgroundColor: color.canvas,
    alignItems: "center",
    justifyContent: "center",
  },
  storeArtClosed: { opacity: 0.6 },
  storeInitial: { fontSize: 40, fontWeight: "800", color: color.ink, letterSpacing: -1 },
  closedTag: { position: "absolute", left: space.sm, top: space.sm },
  storeName: { marginTop: space.sm, fontSize: 15, fontWeight: "700", color: color.ink },
  storeMetaRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 },
  storeMeta: { ...type.caption, flex: 1 },
});
