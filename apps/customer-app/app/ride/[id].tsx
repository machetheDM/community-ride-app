import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  View, Text, StyleSheet, TouchableOpacity,
  ActivityIndicator, Alert, Linking, ScrollView,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { RouteMap } from "@ride/maps-service/native";
import { useAuth } from "@/context/AuthContext";
import { useMapsClient } from "@/hooks/useMapsClient";
import { API_URL } from "@/constants/api";
import { authFetch } from "@/lib/session";

import { color } from "@/constants/theme";
const STAGES = ["REQUESTED", "ACCEPTED", "DRIVER_ARRIVED", "IN_PROGRESS", "COMPLETED"];

const STAGE_META: Record<string, { label: string; sub: string; icon: string }> = {
  REQUESTED:      { label: "Finding your driver", sub: "Connecting you with a nearby driver…", icon: "search" },
  ACCEPTED:       { label: "Driver on the way",    sub: "Your driver is heading to pickup",     icon: "car" },
  DRIVER_ARRIVED: { label: "Driver has arrived",   sub: "Meet your driver at the pickup point", icon: "location" },
  IN_PROGRESS:    { label: "On your way",          sub: "Enjoy your ride!",                     icon: "navigate" },
  COMPLETED:      { label: "Ride completed",       sub: "Thanks for riding with us",            icon: "checkmark-circle" },
  CANCELLED:      { label: "Ride cancelled",       sub: "This ride was cancelled",              icon: "close-circle" },
};

interface Vehicle { make: string; model: string; color: string; licensePlate: string }
interface RideDriver {
  /** The phone is sent only while the trip is active. */
  user: { name: string; phone?: string };
  vehicle: Vehicle | null;
  /**
   * Where the driver is, sent only while the trip is active. The API stopped
   * sending raw coordinates in November 2026, and this screen still read them, so
   * the car never appeared on the map.
   */
  location?: { lat: number; lng: number } | null;
}
interface Ride {
  id: string;
  status: string;
  pickupAddress: string;
  dropoffAddress: string;
  pickupLat: number;
  pickupLng: number;
  dropoffLat: number;
  dropoffLng: number;
  distanceKm: number;
  durationMinutes: number | null;
  fareEstimate: number;
  fareActual: number | null;
  vehicleType: string;
  paymentMethod: string;
  driver: RideDriver | null;
}

export default function RideDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { token } = useAuth();
  const mapsClient = useMapsClient();
  const [ride, setRide] = useState<Ride | null>(null);
  const [loading, setLoading] = useState(true);
  const [cancelling, setCancelling] = useState(false);
  const [polyline, setPolyline] = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const routeFetchedFor = useRef<string | null>(null);

  const fetchRide = useCallback(async () => {
    try {
      // With the token: since November 2026 a ride is readable only by its parties
      // and an admin, and this read without one was answered with 401.
      const res = await authFetch(`${API_URL}/api/rides/${id}`, {
      });
      const json = await res.json();
      if (json.success) setRide(json.data);
    } finally {
      setLoading(false);
    }
  }, [id, token]);

  useEffect(() => {
    fetchRide();
    pollRef.current = setInterval(fetchRide, 5000);
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [fetchRide]);

  useEffect(() => {
    if (ride && (ride.status === "COMPLETED" || ride.status === "CANCELLED") && pollRef.current) {
      clearInterval(pollRef.current);
    }
  }, [ride?.status]);

  /**
   * Fetches the route geometry exactly once per ride.
   *
   * The screen polls every 5 seconds; without the `routeFetchedFor` guard this
   * would bill a Routes call on every poll — around 720 an hour for one open ride,
   * which would burn the entire 10,000/month free tier in half a day. The road
   * between pickup and dropoff does not change while the ride is in progress, so
   * one fetch is correct as well as cheap.
   */
  useEffect(() => {
    if (!ride || routeFetchedFor.current === ride.id) return;
    if (!ride.pickupLat || !ride.dropoffLat) return;

    routeFetchedFor.current = ride.id;
    mapsClient
      .route(
        { lat: ride.pickupLat, lng: ride.pickupLng },
        { lat: ride.dropoffLat, lng: ride.dropoffLng }
      )
      .then((r) => setPolyline(r.polyline))
      // Cosmetic only — the map falls back to a straight line between the pins.
      .catch(() => setPolyline(null));
  }, [ride, mapsClient]);

  const cancelRide = () => {
    Alert.alert("Cancel ride?", "Are you sure you want to cancel this ride?", [
      { text: "No", style: "cancel" },
      {
        text: "Yes, cancel",
        style: "destructive",
        onPress: async () => {
          setCancelling(true);
          try {
            await authFetch(`${API_URL}/api/rides/${id}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ status: "CANCELLED", cancelReason: "Cancelled by customer" }),
            });
            await fetchRide();
          } finally {
            setCancelling(false);
          }
        },
      },
    ]);
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loader}><ActivityIndicator size="large" color={color.brand} /></View>
      </SafeAreaView>
    );
  }

  if (!ride) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loader}>
          <Text style={styles.errorText}>Ride not found</Text>
          <TouchableOpacity style={styles.homeBtn} onPress={() => router.replace("/(tabs)")}>
            <Text style={styles.homeBtnText}>Go Home</Text>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    );
  }

  const meta = STAGE_META[ride.status] ?? STAGE_META.REQUESTED;
  const currentStageIdx = STAGES.indexOf(ride.status);
  const isCancelled = ride.status === "CANCELLED";
  const canCancel = ride.status === "REQUESTED" || ride.status === "ACCEPTED";

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 40 }}>
        {/* Live route. Hidden once the ride is over — a finished trip does not need
            a tracking map, and the driver marker would be stale. */}
        {ride.pickupLat && ride.dropoffLat && !isCancelled && ride.status !== "COMPLETED" ? (
          <RouteMap
            style={styles.map}
            pickup={{ lat: ride.pickupLat, lng: ride.pickupLng }}
            dropoff={{ lat: ride.dropoffLat, lng: ride.dropoffLng }}
            polyline={polyline}
            driver={
              ride.driver?.location ?? null
            }
          />
        ) : null}

        {/* Status hero */}
        <View style={[styles.hero, isCancelled && styles.heroCancelled]}>
          <View style={[styles.heroIcon, isCancelled && { backgroundColor: color.dangerSoft, borderColor: color.danger }]}>
            <Ionicons name={meta.icon as never} size={32} color={isCancelled ? color.danger : color.brand} />
          </View>
          <Text style={styles.heroTitle}>{meta.label}</Text>
          <Text style={styles.heroSub}>{meta.sub}</Text>
        </View>

        {/* Progress timeline */}
        {!isCancelled && (
          <View style={styles.timeline}>
            {STAGES.slice(0, 4).map((stage, idx) => {
              const done = idx <= currentStageIdx;
              const active = idx === currentStageIdx;
              return (
                <View key={stage} style={styles.timelineItem}>
                  <View style={[styles.timelineDot, done && styles.timelineDotDone, active && styles.timelineDotActive]}>
                    {done && <Ionicons name="checkmark" size={12} color={color.onInk} />}
                  </View>
                  {idx < 3 && <View style={[styles.timelineLine, done && styles.timelineLineDone]} />}
                </View>
              );
            })}
          </View>
        )}

        {/* Route card */}
        <View style={styles.card}>
          <View style={styles.routeRow}>
            <View style={styles.dotGreen} />
            <View style={{ flex: 1 }}>
              <Text style={styles.routeLabel}>PICKUP</Text>
              <Text style={styles.routeText}>{ride.pickupAddress}</Text>
            </View>
          </View>
          <View style={styles.routeDivider} />
          <View style={styles.routeRow}>
            <View style={styles.dotRed} />
            <View style={{ flex: 1 }}>
              <Text style={styles.routeLabel}>DROPOFF</Text>
              <Text style={styles.routeText}>{ride.dropoffAddress}</Text>
            </View>
          </View>
        </View>

        {/* Driver card */}
        {ride.driver ? (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Your Driver</Text>
            <View style={styles.driverRow}>
              <View style={styles.driverAvatar}>
                <Text style={styles.driverAvatarText}>{ride.driver.user.name.charAt(0).toUpperCase()}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.driverName}>{ride.driver.user.name}</Text>
                {ride.driver.vehicle && (
                  <Text style={styles.driverVehicle}>
                    {ride.driver.vehicle.color} {ride.driver.vehicle.make} {ride.driver.vehicle.model} · {ride.driver.vehicle.licensePlate}
                  </Text>
                )}
              </View>
              <TouchableOpacity
                style={styles.callBtn}
                onPress={() => Linking.openURL(`tel:${ride.driver?.user.phone}`)}
              >
                <Ionicons name="call" size={18} color={color.brand} />
              </TouchableOpacity>
            </View>
            <TouchableOpacity
              onPress={() =>
                router.push({
                  pathname: "/report",
                  params: { kind: "ride", id: ride.id, side: "PASSENGER", about: ride.driver?.user.name.split(" ")[0] ?? "" },
                } as never)
              }
              style={{ marginTop: 12 }}
            >
              <Text style={{ color: color.danger, fontWeight: "600" }}>Report the driver</Text>
            </TouchableOpacity>
          </View>
        ) : !isCancelled && ride.status === "REQUESTED" ? (
          <View style={styles.card}>
            <View style={styles.searchingRow}>
              <ActivityIndicator color={color.brand} />
              <Text style={styles.searchingText}>Searching for a driver nearby…</Text>
            </View>
          </View>
        ) : null}

        {/* Fare card */}
        <View style={styles.card}>
          <View style={styles.fareRow}>
            <Text style={styles.fareLabel}>{ride.fareActual ? "Final fare" : "Estimated fare"}</Text>
            <Text style={styles.fareAmount}>R{ride.fareActual ?? ride.fareEstimate}</Text>
          </View>
          <View style={styles.fareRow}>
            <Text style={styles.fareSub}>Payment</Text>
            <Text style={styles.fareSub}>{ride.paymentMethod}</Text>
          </View>
          <View style={styles.fareRow}>
            <Text style={styles.fareSub}>Vehicle</Text>
            <Text style={styles.fareSub}>{ride.vehicleType}</Text>
          </View>
          {/* Real routed figures. Rendered only when present, so an older ride
              booked before routing existed shows nothing rather than "0 km". */}
          {ride.distanceKm > 0 ? (
            <View style={styles.fareRow}>
              <Text style={styles.fareSub}>Trip</Text>
              <Text style={styles.fareSub}>
                {ride.distanceKm.toFixed(1)} km
                {ride.durationMinutes ? ` · ${ride.durationMinutes} min` : ""}
              </Text>
            </View>
          ) : null}
        </View>

        {/* Actions */}
        {canCancel && (
          <TouchableOpacity style={styles.cancelBtn} onPress={cancelRide} disabled={cancelling}>
            {cancelling ? <ActivityIndicator color={color.danger} /> : <Text style={styles.cancelBtnText}>Cancel Ride</Text>}
          </TouchableOpacity>
        )}
        {(ride.status === "COMPLETED" || isCancelled) && (
          <TouchableOpacity style={styles.homeBtn} onPress={() => router.replace("/(tabs)")}>
            <Text style={styles.homeBtnText}>Back to Home</Text>
          </TouchableOpacity>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: color.canvas },
  loader: { flex: 1, alignItems: "center", justifyContent: "center", gap: 16 },
  errorText: { fontSize: 16, color: color.subtle },
  map: { height: 220, marginHorizontal: 20, marginTop: 16, borderRadius: 16 },
  hero: { alignItems: "center", paddingVertical: 28, gap: 8 },
  heroCancelled: {},
  heroIcon: {
    width: 72, height: 72, borderRadius: 36, backgroundColor: color.brandSoft,
    borderWidth: 2, borderColor: color.brand, alignItems: "center", justifyContent: "center", marginBottom: 6,
  },
  heroTitle: { fontSize: 20, fontWeight: "800", color: color.ink },
  heroSub: { fontSize: 14, color: color.muted, textAlign: "center", paddingHorizontal: 40 },
  timeline: { flexDirection: "row", alignItems: "center", justifyContent: "center", paddingHorizontal: 40, marginBottom: 20 },
  timelineItem: { flexDirection: "row", alignItems: "center" },
  timelineDot: {
    width: 24, height: 24, borderRadius: 12, backgroundColor: color.surface,
    borderWidth: 2, borderColor: color.line, alignItems: "center", justifyContent: "center",
  },
  timelineDotDone: { backgroundColor: color.ink, borderColor: color.ink },
  timelineDotActive: { borderColor: color.ink, backgroundColor: color.ink },
  timelineLine: { width: 40, height: 2, backgroundColor: color.line },
  timelineLineDone: { backgroundColor: color.ink },
  card: {
    marginHorizontal: 20, marginBottom: 14, backgroundColor: color.surface,
    borderRadius: 16, borderWidth: 1, borderColor: color.line, padding: 16,
  },
  cardTitle: { fontSize: 13, fontWeight: "700", color: color.muted, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 12 },
  routeRow: { flexDirection: "row", alignItems: "flex-start", gap: 12, paddingVertical: 4 },
  dotGreen: { width: 10, height: 10, borderRadius: 5, backgroundColor: color.brand, marginTop: 4 },
  dotRed: { width: 10, height: 10, borderRadius: 5, backgroundColor: color.danger, marginTop: 4 },
  routeLabel: { fontSize: 10, fontWeight: "700", color: color.subtle, letterSpacing: 0.5 },
  routeText: { fontSize: 14, color: color.ink, marginTop: 2 },
  routeDivider: { height: 1, backgroundColor: color.canvas, marginVertical: 10, marginLeft: 22 },
  driverRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  driverAvatar: {
    width: 48, height: 48, borderRadius: 24, backgroundColor: color.brandSoft,
    borderWidth: 1, borderColor: color.brandSoft, alignItems: "center", justifyContent: "center",
  },
  driverAvatarText: { fontSize: 18, fontWeight: "800", color: color.brand },
  driverName: { fontSize: 15, fontWeight: "700", color: color.ink },
  driverVehicle: { fontSize: 12, color: color.muted, marginTop: 2 },
  callBtn: {
    width: 44, height: 44, borderRadius: 22, backgroundColor: color.brandSoft,
    borderWidth: 1, borderColor: color.brandSoft, alignItems: "center", justifyContent: "center",
  },
  searchingRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  searchingText: { fontSize: 14, color: color.muted },
  fareRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 5 },
  fareLabel: { fontSize: 15, fontWeight: "700", color: color.ink },
  fareAmount: { fontSize: 20, fontWeight: "800", color: color.brand },
  fareSub: { fontSize: 13, color: color.muted },
  cancelBtn: {
    marginHorizontal: 20, marginTop: 6, borderRadius: 14, paddingVertical: 15,
    borderWidth: 1, borderColor: color.danger, alignItems: "center",
  },
  cancelBtnText: { fontSize: 15, fontWeight: "700", color: color.danger },
  homeBtn: {
    marginHorizontal: 20, marginTop: 6, borderRadius: 14, paddingVertical: 15,
    backgroundColor: color.ink, alignItems: "center",
  },
  homeBtnText: { fontSize: 15, fontWeight: "800", color: color.onInk },
});
