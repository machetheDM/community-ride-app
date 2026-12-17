import React, { useState, useEffect, useCallback, useRef } from "react";
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, ActivityIndicator, RefreshControl } from "react-native";
import { Alert } from "@/components/ui";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useAuth } from "@/context/AuthContext";
import { API_URL } from "@/constants/api";
import { authFetch } from "@/lib/session";
import { RiderHome } from "@/components/RiderHome";
import { positionMessage, useReportPosition } from "@/hooks/useReportPosition";

import { color } from "@/constants/theme";
interface DriverProfile {
  id: string;
  isOnline: boolean;
  isApproved: boolean;
  rating: number;
  totalRides: number;
  user: { name: string; phone: string };
  vehicle: { make: string; model: string; color: string; licensePlate: string } | null;
}

/**
 * A waiting request, as GET /api/rides/available returns it since November 2026:
 * suburbs and rounded distances, never the customer's name, phone or exact
 * address, which come with the ride once it is accepted (threat model RD-7).
 * This screen still read the old shape until Phase 2, so the cards showed blanks.
 */
interface AvailableRide {
  id: string;
  pickupArea: string | null;
  dropoffArea: string | null;
  distanceKm: number;
  pickupDistanceKm: number | null;
  fareEstimate: number | string;
  vehicleType: string;
}

/** A ride this driver holds, from GET /api/rides: the parties see the addresses and a first name. */
interface ActiveRide {
  id: string;
  status: string;
  dropoffAddress: string;
  fareEstimate: number | string;
  customer: { name: string; phone?: string };
}

/**
 * The operator app serves drivers and scooter riders. A rider gets the delivery
 * home; everyone else the driver dashboard. A wrapper, so neither screen's hooks
 * run for the other role.
 */
export default function Home() {
  const { user } = useAuth();
  return user?.role === "RIDER" ? <RiderHome /> : <DriverDashboard />;
}

function DriverDashboard() {
  const router = useRouter();
  const { user, token } = useAuth();
  const [driver, setDriver] = useState<DriverProfile | null>(null);
  const [rides, setRides] = useState<AvailableRide[]>([]);
  const [activeRide, setActiveRide] = useState<ActiveRide | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [toggling, setToggling] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // Without a reported position the API cannot say how far a pickup is, and the
  // customer never gets the "driver arriving" alert. The app never sent one.
  const { state: positionState } = useReportPosition("/api/drivers/me", token, Boolean(driver?.isOnline));
  const locationNote = driver?.isOnline ? positionMessage(positionState) : null;

  const fetchDriver = useCallback(async () => {
    if (!token) return;
    try {
      const res = await authFetch(`${API_URL}/api/drivers/me`);
      const json = await res.json();
      if (json.success) setDriver(json.data);
    } catch {
      setDriver(null);
    }
  }, [token]);

  const fetchRides = useCallback(async () => {
    if (!token) return;
    try {
      // Active ride this driver is already handling
      const activeRes = await authFetch(`${API_URL}/api/rides?active=true`);
      const activeJson = await activeRes.json();
      const mine: ActiveRide[] = (activeJson.data?.items ?? []).filter(
        (r: ActiveRide) => r.status !== "REQUESTED"
      );
      setActiveRide(mine[0] ?? null);

      // Available unassigned requests
      const res = await authFetch(`${API_URL}/api/rides/available`);
      const json = await res.json();
      if (json.success) setRides(json.data);
    } catch {
      setRides([]);
    }
  }, [token]);

  const loadAll = useCallback(async () => {
    await Promise.all([fetchDriver(), fetchRides()]);
    setLoading(false);
  }, [fetchDriver, fetchRides]);

  useEffect(() => { loadAll(); }, [loadAll]);

  // Poll for new requests while online.
  useEffect(() => {
    if (driver?.isOnline) {
      pollRef.current = setInterval(fetchRides, 6000);
      return () => { if (pollRef.current) clearInterval(pollRef.current); };
    }
  }, [driver?.isOnline, fetchRides]);

  const toggleOnline = async (value: boolean) => {
    if (!driver) return;
    setToggling(true);
    setDriver({ ...driver, isOnline: value });
    try {
      await authFetch(`${API_URL}/api/drivers/me`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isOnline: value }),
      });
      if (value) fetchRides();
    } catch {
      setDriver({ ...driver, isOnline: !value });
    } finally {
      setToggling(false);
    }
  };

  const acceptRide = async (rideId: string) => {
    try {
      const res = await authFetch(`${API_URL}/api/rides/${rideId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "ACCEPTED" }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? "Failed");
      router.push({ pathname: "/ride/[id]", params: { id: rideId } });
    } catch (e: unknown) {
      Alert.alert("Could not accept", e instanceof Error ? e.message : "Try again");
    }
  };

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadAll();
    setRefreshing(false);
  }, [loadAll]);

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loader}><ActivityIndicator size="large" color={color.brand} /></View>
      </SafeAreaView>
    );
  }

  const notDriver = !driver;
  const isOnline = driver?.isOnline ?? false;

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={color.brand} />}
      >
        {/* Header */}
        <View style={styles.header}>
          <View>
            <Text style={styles.greeting}>Hi, {user?.name ?? "Driver"}</Text>
            <Text style={styles.sub}>{driver?.vehicle ? `${driver.vehicle.color} ${driver.vehicle.make} ${driver.vehicle.model}` : "Manage your rides & status"}</Text>
          </View>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{user?.name?.charAt(0).toUpperCase() ?? "D"}</Text>
          </View>
        </View>

        {notDriver ? (
          <View style={styles.notDriverCard}>
            <Ionicons name="alert-circle-outline" size={40} color={color.brand} />
            <Text style={styles.notDriverTitle}>Not a registered driver</Text>
            <Text style={styles.notDriverSub}>This account is not set up as a driver yet. An admin registers drivers in the portal.</Text>
          </View>
        ) : (
          <>
            {/* Going online is the one thing this screen is for, so it is the one big button. */}
            {isOnline ? (
              <View style={styles.onlineCard}>
                <View style={styles.statusDotActive} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.onlineTitle}>You're online</Text>
                  <Text style={styles.onlineSub}>Looking for ride requests near you</Text>
                </View>
                <TouchableOpacity onPress={() => toggleOnline(false)} disabled={toggling} hitSlop={8}>
                  <Text style={styles.goOffline}>{toggling ? "…" : "Go offline"}</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity
                style={[styles.goOnline, toggling && { opacity: 0.6 }]}
                onPress={() => toggleOnline(true)}
                disabled={toggling}
                activeOpacity={0.85}
                accessibilityRole="button"
              >
                {toggling ? <ActivityIndicator color={color.onInk} /> : <Text style={styles.goOnlineText}>Go online</Text>}
              </TouchableOpacity>
            )}

            {locationNote ? <Text style={styles.locationNote}>{locationNote}</Text> : null}

            {/* Today's Stats */}
            <Text style={styles.sectionTitle}>Your stats</Text>
            <View style={styles.statsGrid}>
              {[
                { label: "Rides", value: String(driver?.totalRides ?? 0), icon: "car-outline", color: color.ink },
                { label: "Rating", value: driver?.rating ? driver.rating.toFixed(1) : "—", icon: "star-outline", color: color.ink },
                { label: "Account", value: driver?.isApproved ? "Approved" : "Pending", icon: "shield-checkmark-outline", color: color.ink },
              ].map((stat) => (
                <View key={stat.label} style={styles.statCard}>
                  <Ionicons name={stat.icon as never} size={20} color={stat.color} />
                  <Text style={styles.statValue}>{stat.value}</Text>
                  <Text style={styles.statLabel}>{stat.label}</Text>
                </View>
              ))}
            </View>

            {/* Active ride */}
            {activeRide && (
              <>
                <Text style={styles.sectionTitle}>Current trip</Text>
                <TouchableOpacity
                  style={styles.activeCard}
                  activeOpacity={0.85}
                  onPress={() => router.push({ pathname: "/ride/[id]", params: { id: activeRide.id } })}
                >
                  <View style={styles.activeTop}>
                    <View style={styles.activeBadge}><Text style={styles.activeBadgeText}>IN PROGRESS</Text></View>
                    <Text style={styles.activeFare}>R{activeRide.fareEstimate}</Text>
                  </View>
                  <Text style={styles.activeRoute} numberOfLines={1}>→ {activeRide.dropoffAddress}</Text>
                  <Text style={styles.activeCustomer}>{activeRide.customer.name}</Text>
                </TouchableOpacity>
              </>
            )}

            {/* Ride Requests */}
            <Text style={styles.sectionTitle}>Ride requests</Text>
            {!isOnline ? (
              <View style={styles.emptyRequests}>
                <Ionicons name="car-outline" size={48} color={color.subtle} />
                <Text style={styles.offlineText}>Go online to see requests</Text>
              </View>
            ) : rides.length === 0 ? (
              <View style={styles.emptyRequests}>
                <View style={styles.pulseDot} />
                <Text style={styles.waitingText}>Waiting for requests...</Text>
                <Text style={styles.waitingSub}>New ride requests will appear here</Text>
              </View>
            ) : (
              rides.map((ride) => (
                <View key={ride.id} style={styles.requestCard}>
                  <View style={styles.requestTop}>
                    <View style={styles.requestCustomer}>
                      <View style={styles.custAvatar}>
                        <Ionicons name="navigate" size={16} color={color.brand} />
                      </View>
                      <View>
                        <Text style={styles.custName}>
                          {ride.pickupDistanceKm !== null ? `${ride.pickupDistanceKm} km away` : "Nearby"}
                        </Text>
                        <Text style={styles.vehicleTag}>
                          {ride.vehicleType} · {Number(ride.distanceKm).toFixed(1)} km trip
                        </Text>
                      </View>
                    </View>
                    <Text style={styles.requestFare}>R{Number(ride.fareEstimate).toFixed(2)}</Text>
                  </View>
                  {/* Suburbs only until the ride is accepted; the address comes with it. */}
                  <View style={styles.routeBlock}>
                    <View style={styles.routeRow}>
                      <View style={styles.dotGreen} />
                      <Text style={styles.routeText} numberOfLines={1}>{ride.pickupArea ?? "Pickup area not shown"}</Text>
                    </View>
                    <View style={styles.routeRow}>
                      <View style={styles.dotRed} />
                      <Text style={styles.routeText} numberOfLines={1}>{ride.dropoffArea ?? "Drop-off area not shown"}</Text>
                    </View>
                  </View>
                  <TouchableOpacity style={styles.acceptBtn} onPress={() => acceptRide(ride.id)} activeOpacity={0.85}>
                    <Text style={styles.acceptBtnText}>Accept ride</Text>
                  </TouchableOpacity>
                </View>
              ))
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: color.canvas },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 8,
  },
  greeting: { fontSize: 20, fontWeight: "700", color: color.ink },
  sub: { fontSize: 13, color: color.muted, marginTop: 2 },
  loader: { flex: 1, alignItems: "center", justifyContent: "center" },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: color.brandSoft,
    borderWidth: 1,
    borderColor: color.brandSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarText: { fontSize: 16, fontWeight: "800", color: color.brand },
  notDriverCard: {
    margin: 20, padding: 24, backgroundColor: color.surface, borderRadius: 16,
    borderWidth: 1, borderColor: color.line, alignItems: "center", gap: 8,
  },
  notDriverTitle: { fontSize: 16, fontWeight: "700", color: color.ink },
  notDriverSub: { fontSize: 13, color: color.muted, textAlign: "center", lineHeight: 19 },
  onlineCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginHorizontal: 20,
    marginTop: 8,
    padding: 16,
    borderRadius: 16,
    backgroundColor: color.brandSoft,
  },
  statusDotActive: { width: 10, height: 10, borderRadius: 5, backgroundColor: color.brand },
  onlineTitle: { fontSize: 17, fontWeight: "700", color: color.ink },
  onlineSub: { fontSize: 13, color: color.ink2, marginTop: 2 },
  goOffline: { fontSize: 14, fontWeight: "700", color: color.ink, textDecorationLine: "underline" },
  goOnline: {
    marginHorizontal: 20,
    marginTop: 8,
    height: 60,
    borderRadius: 16,
    backgroundColor: color.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  goOnlineText: { fontSize: 18, fontWeight: "800", color: color.onInk, letterSpacing: -0.2 },
  locationNote: { color: color.warn, fontSize: 13, lineHeight: 18, marginHorizontal: 20, marginTop: 10 },
  sectionTitle: {
    fontSize: 15,
    fontWeight: "700",
    color: color.ink,
    paddingHorizontal: 20,
    marginTop: 20,
    marginBottom: 12,
  },
  statsGrid: {
    flexDirection: "row",
    paddingHorizontal: 16,
    gap: 10,
  },
  statCard: {
    flex: 1,
    backgroundColor: color.surface,
    borderRadius: 12,
    padding: 14,
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: color.line,
  },
  statValue: { fontSize: 18, fontWeight: "700", color: color.ink },
  statLabel: { fontSize: 11, color: color.muted },
  emptyRequests: {
    alignItems: "center",
    justifyContent: "center",
    marginHorizontal: 20,
    paddingVertical: 40,
    backgroundColor: color.surface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: color.line,
    gap: 8,
  },
  pulseDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: color.brand,
  },
  waitingText: { fontSize: 15, fontWeight: "600", color: color.ink2 },
  waitingSub: { fontSize: 12, color: color.subtle },
  offlineText: { fontSize: 14, color: color.subtle },
  activeCard: {
    marginHorizontal: 20, backgroundColor: color.brandSoft, borderRadius: 16,
    borderWidth: 1, borderColor: color.brandSoft, padding: 16, gap: 6,
  },
  activeTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  activeBadge: { backgroundColor: color.brandSoft, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  activeBadgeText: { fontSize: 11, fontWeight: "700", color: color.brand },
  activeFare: { fontSize: 18, fontWeight: "800", color: color.brand },
  activeRoute: { fontSize: 14, color: color.ink, fontWeight: "600" },
  activeCustomer: { fontSize: 12, color: color.muted },
  requestCard: {
    marginHorizontal: 20, marginBottom: 12, backgroundColor: color.surface, borderRadius: 16,
    borderWidth: 1, borderColor: color.line, padding: 16, gap: 12,
  },
  requestTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  requestCustomer: { flexDirection: "row", alignItems: "center", gap: 10 },
  custAvatar: {
    width: 40, height: 40, borderRadius: 20, backgroundColor: color.line,
    alignItems: "center", justifyContent: "center",
  },
  custAvatarText: { fontSize: 16, fontWeight: "800", color: color.ink2 },
  custName: { fontSize: 14, fontWeight: "700", color: color.ink },
  vehicleTag: { fontSize: 11, color: color.muted, marginTop: 2 },
  requestFare: { fontSize: 20, fontWeight: "800", color: color.brand },
  routeBlock: { gap: 8 },
  routeRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  dotGreen: { width: 8, height: 8, borderRadius: 4, backgroundColor: color.brand },
  dotRed: { width: 8, height: 8, borderRadius: 4, backgroundColor: color.danger },
  routeText: { flex: 1, fontSize: 13, color: color.ink2 },
  acceptBtn: { backgroundColor: color.brand, borderRadius: 12, paddingVertical: 13, alignItems: "center" },
  acceptBtnText: { fontSize: 15, fontWeight: "800", color: color.onInk },
});
