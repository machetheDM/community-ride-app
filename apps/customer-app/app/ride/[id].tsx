import React, { useState, useEffect, useCallback, useRef } from "react";
import { Linking, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { RouteMap } from "@ride/maps-service/native";
import { useAuth } from "@/context/AuthContext";
import { useMapsClient } from "@/hooks/useMapsClient";
import { API_URL } from "@/constants/api";
import { authFetch } from "@/lib/session";
import { color, radius, shadow, size, space, type, rands } from "@/constants/theme";
import { Badge, Button, Card, EmptyState, FrostPanel, IconButton, KeyValue, MapCanvas, PulseDot, Rise, RollNumber, RouteCard, RouteFill, RouteRunner, Skeleton, SlideUp, Alert } from "@/components/ui";

const STAGES = ["REQUESTED", "ACCEPTED", "DRIVER_ARRIVED", "IN_PROGRESS", "COMPLETED"];

const STAGE_META: Record<string, { label: string; sub: string; icon: string }> = {
  REQUESTED:      { label: "Finding your driver", sub: "Asking drivers near you. This usually takes a minute or two", icon: "search" },
  ACCEPTED:       { label: "Driver on the way",    sub: "Your driver is heading to pickup",     icon: "car" },
  DRIVER_ARRIVED: { label: "Driver has arrived",   sub: "Meet your driver at the pickup point", icon: "location" },
  IN_PROGRESS:    { label: "On your way",          sub: "Sit back. Pay the driver in cash at the end",                     icon: "navigate" },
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
  /** How many people (R1), and the note left for the driver (R2). */
  passengers?: number;
  pickupNote?: string | null;
  /** What is paid, after any group discount the driver gave; worked out by the server. */
  amountDue?: { fare: number; discountPercent: number; discount: number; payable: number };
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
   * which would burn the entire 5,000/month free tier in about seven hours. The road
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
      <SafeAreaView style={styles.container} edges={["bottom"]}>
        <View style={styles.pad} accessibilityLabel="Loading your ride" accessibilityRole="progressbar">
          <Skeleton height={200} rounded={radius.lg} />
          <Skeleton height={96} rounded={radius.lg} />
          <Skeleton height={120} rounded={radius.lg} />
        </View>
      </SafeAreaView>
    );
  }

  if (!ride) {
    return (
      <SafeAreaView style={styles.container} edges={["bottom"]}>
        <EmptyState
          icon="car-outline"
          tone="danger"
          title="Could not open this ride"
          body="Check your connection and try again."
          action={{ title: "Back to home", onPress: () => router.replace("/(tabs)") }}
        />
      </SafeAreaView>
    );
  }

  const meta = STAGE_META[ride.status] ?? STAGE_META.REQUESTED;
  const currentStageIdx = STAGES.indexOf(ride.status);
  const isCancelled = ride.status === "CANCELLED";
  const isDone = ride.status === "COMPLETED";
  const live = !isCancelled && !isDone;
  const canCancel = ride.status === "REQUESTED" || ride.status === "ACCEPTED";
  const STEP_SHORT = ["Requested", "Driver coming", "Arrived", "On the way"];

  return (
    <View style={styles.container}>
      {/* The map is the screen (round 3): the live route behind everything, the trip floating
          over it. Once the ride is over a drawn town stands in: a finished trip needs no
          tracking, and the driver marker would be stale. */}
      <View style={StyleSheet.absoluteFill}>
        {ride.pickupLat && ride.dropoffLat && live ? (
          <RouteMap
            style={StyleSheet.absoluteFill}
            pickup={{ lat: ride.pickupLat, lng: ride.pickupLng }}
            dropoff={{ lat: ride.dropoffLat, lng: ride.dropoffLng }}
            polyline={polyline}
            driver={ride.driver?.location ?? null}
          />
        ) : (
          <MapCanvas />
        )}
      </View>
    <SafeAreaView style={{ flex: 1 }} edges={["bottom"]}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.pad}>
        {/* The map shows through above the cards. */}
        <View style={styles.window} pointerEvents="none" />

        {/* Where the ride is, in one line, read out when it changes. */}
        <SlideUp>
        <Card tone={live ? "ink" : isCancelled ? "raised" : "brand"} style={[styles.hero, live && shadow.float]}>
          {/* A new stage slides in; the card itself stays put. */}
          <SlideUp key={ride.status} distance={16} style={{ gap: space.sm }}>
          <View style={styles.heroTop}>
            {live ? <PulseDot tone="live" /> : (
              <Ionicons name={meta.icon as never} size={22} color={isCancelled ? color.danger : color.brand} />
            )}
            <Text
              style={[styles.heroTitle, live && { color: color.onInk }, isCancelled && { color: color.danger }]}
              accessibilityLiveRegion="polite"
              accessibilityRole="header"
            >
              {meta.label}
            </Text>
          </View>
          <Text style={[styles.heroSub, live && { color: color.onInkMuted }]}>{meta.sub}</Text>
          </SlideUp>
          {ride.status === "REQUESTED" ? <RouteRunner width={180} track={color.ink2} /> : null}

          {live ? (
            <View style={styles.steps}>
              {STEP_SHORT.map((label, idx) => {
                const done = idx <= currentStageIdx;
                return (
                  <View key={label} style={styles.step}>
                    <RouteFill on={done} style={styles.stepBar} />
                    <Text style={[styles.stepLabel, done && styles.stepLabelDone]} numberOfLines={1}>{label}</Text>
                  </View>
                );
              })}
            </View>
          ) : null}
        </Card>
        </SlideUp>

        {ride.driver ? (
          <Rise index={1}>
          <FrostPanel style={styles.frostCard}>
            <Text style={styles.overline}>Your driver</Text>
            <View style={styles.driverRow}>
              <View style={styles.driverAvatar}>
                <Text style={styles.driverAvatarText}>{ride.driver.user.name.charAt(0).toUpperCase()}</Text>
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={type.heading}>{ride.driver.user.name}</Text>
                {ride.driver.vehicle && (
                  <Text style={type.caption}>
                    {ride.driver.vehicle.color} {ride.driver.vehicle.make} {ride.driver.vehicle.model}
                  </Text>
                )}
              </View>
              {ride.driver.user.phone && live ? (
                <IconButton
                  icon="call"
                  label={`Call ${ride.driver.user.name}`}
                  variant="ink"
                  onPress={() => Linking.openURL(`tel:${ride.driver?.user.phone}`)}
                />
              ) : null}
            </View>
            {/* The server sends the plate only while the trip is active. */}
            {ride.driver.vehicle?.licensePlate ? (
              <View style={styles.plate}>
                <Text style={styles.plateText}>{ride.driver.vehicle.licensePlate}</Text>
              </View>
            ) : null}
            <Button
              title="Report the driver"
              icon="flag-outline"
              variant="ghost"
              size="md"
              fullWidth={false}
              style={styles.report}
              onPress={() =>
                router.push({
                  pathname: "/report",
                  params: { kind: "ride", id: ride.id, side: "PASSENGER", about: ride.driver?.user.name.split(" ")[0] ?? "" },
                } as never)
              }
            />
          </FrostPanel>
          </Rise>
        ) : null}

        <Rise index={2}>
          <RouteCard
            tone="frost"
            from={{ label: "Your location", title: ride.pickupAddress, detail: ride.pickupNote ? `Note for the driver: ${ride.pickupNote}` : null }}
            to={{ label: "Your destination", title: ride.dropoffAddress }}
            // The time band carries only what the server sent: the routed distance and minutes.
            times={ride.distanceKm > 0 && ride.durationMinutes ? {
              from: { value: `${ride.distanceKm.toFixed(1)} km`, label: "Distance" },
              to: { value: `about ${ride.durationMinutes} min`, label: "On the road" },
            } : null}
          />
        </Rise>

        <Rise index={3}>
        <FrostPanel style={styles.frostCard}>
          {/* Once a driver accepts, the amount is settled: any group discount they gave is in it (R1). */}
          <View style={styles.fareTop}>
            <Text style={type.bodyStrong}>
              {ride.fareActual ? "Final fare" : ride.status === "REQUESTED" ? "Estimated fare" : "You pay"}
            </Text>
            <View testID="amount-due">
              <RollNumber value={Number(ride.fareActual ?? ride.amountDue?.payable ?? ride.fareEstimate)} style={type.amountLarge}>
                {rands(ride.fareActual ?? ride.amountDue?.payable ?? ride.fareEstimate)}
              </RollNumber>
            </View>
          </View>
          {ride.amountDue && ride.amountDue.discount > 0 ? (
            <View accessibilityLiveRegion="polite">
              <KeyValue label={`Fare for ${ride.passengers ?? 2} people`} value={rands(ride.amountDue.fare)} />
              <KeyValue
                label={`Group discount from your driver (${ride.amountDue.discountPercent}%)`}
                value={`-${rands(ride.amountDue.discount)}`}
              />
            </View>
          ) : (ride.passengers ?? 1) > 1 && ride.status === "REQUESTED" ? (
            <Text style={type.caption}>
              {`For ${ride.passengers} people. The driver who accepts may give a group discount; you see the final amount here as soon as they accept.`}
            </Text>
          ) : null}
          <View style={styles.fareMeta}>
            <Badge label={ride.paymentMethod === "CASH" ? "Cash" : ride.paymentMethod} tone="brand" />
            {(ride.passengers ?? 1) > 1 ? <Badge label={`${ride.passengers} people`} /> : null}
            <Badge label={ride.vehicleType.charAt(0) + ride.vehicleType.slice(1).toLowerCase()} />
          </View>
        </FrostPanel>
        </Rise>

        {canCancel && <Button title="Cancel ride" variant="danger" onPress={cancelRide} loading={cancelling} />}
        {!live && <Button title="Back to home" onPress={() => router.replace("/(tabs)")} />}
      </ScrollView>
    </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: color.sunken },
  window: { height: 230 },
  frostCard: { padding: space.xs },
  pad: { padding: space.xl, paddingBottom: space.xxxl, gap: space.md },
  map: { height: 220, borderRadius: radius.xl },
  hero: { gap: space.sm, padding: space.xl, borderRadius: radius.xl },
  heroTop: { flexDirection: "row", alignItems: "center", gap: space.md },
  heroTitle: { ...type.title, flex: 1 },
  heroSub: { ...type.body, color: color.muted },
  steps: { flexDirection: "row", gap: space.xs, marginTop: space.md },
  step: { flex: 1, gap: space.xs },
  stepBar: { height: 4, borderRadius: 2, backgroundColor: color.ink2 },
  stepLabel: { fontSize: 11, color: color.onInkMuted },
  stepLabelDone: { color: color.onInk, fontWeight: "700" },
  overline: { ...type.overline, marginBottom: space.xs },
  driverRow: { flexDirection: "row", alignItems: "center", gap: space.md },
  driverAvatar: {
    width: 52, height: 52, borderRadius: 26, backgroundColor: color.surface,
    alignItems: "center", justifyContent: "center",
  },
  driverAvatarText: { fontSize: 20, fontWeight: "800", color: color.ink },
  plate: {
    alignSelf: "flex-start", marginTop: space.md, paddingHorizontal: space.md, paddingVertical: space.xs,
    borderRadius: radius.sm, borderWidth: 1.5, borderColor: color.ink,
  },
  plateText: { fontSize: 16, fontWeight: "800", letterSpacing: 1.5, color: color.ink },
  report: { marginTop: space.sm, marginLeft: -space.md, minHeight: size.touch },
  fareTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  fareMeta: { flexDirection: "row", gap: space.sm, marginTop: space.sm, marginBottom: space.xs },
});
