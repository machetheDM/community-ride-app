import React, { useState, useEffect, useCallback, useRef } from "react";
import { View, Text, StyleSheet, Linking, ScrollView, Platform } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { RouteMap } from "@ride/maps-service/native";
import { useAuth } from "@/context/AuthContext";
import { useMapsClient } from "@/hooks/useMapsClient";
import { API_URL } from "@/constants/api";
import { authFetch } from "@/lib/session";
import { maskPhone } from "@/lib/phone";
import { color, radius, shadow, space, type, rands } from "@/constants/theme";
import { Alert, Badge, BottomBar, Button, Card, EmptyState, FrostPanel, IconButton, KeyValue, MapCanvas, PulseDot, Rise, RouteCard, Skeleton, SlideUp } from "@/components/ui";
// Maps the current status to the next action a driver can take.
const NEXT_ACTION: Record<string, { label: string; next: string } | null> = {
  ACCEPTED:       { label: "I have arrived at the pickup", next: "DRIVER_ARRIVED" },
  DRIVER_ARRIVED: { label: "Start the trip",               next: "IN_PROGRESS" },
  IN_PROGRESS:    { label: "Complete the trip",            next: "COMPLETED" },
  COMPLETED:      null,
  CANCELLED:      null,
};

const STATUS_LABEL: Record<string, string> = {
  ACCEPTED:       "Heading to pickup",
  DRIVER_ARRIVED: "Waiting for customer",
  IN_PROGRESS:    "Trip in progress",
  COMPLETED:      "Trip completed",
  CANCELLED:      "Ride cancelled",
};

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
  /** How many people (R1), and the customer's note when the pickup has no name (R2). */
  passengers?: number;
  pickupNote?: string | null;
  /** What the customer pays, after any group discount; worked out by the server. */
  amountDue?: { fare: number; discountPercent: number; discount: number; payable: number };
  /** The phone is sent only while the trip is active. */
  customer: { name: string; phone?: string };
}

/**
 * Hands off to the device's own navigation app.
 *
 * Turn-by-turn guidance is not something to rebuild inside this app, and opening
 * Google Maps this way is a URL scheme rather than an API call — it consumes no
 * Maps Platform quota and costs nothing.
 */
/** What to collect: the final fare once completed, else the amount after any group discount. */
function toCollect(ride: Ride): number {
  return ride.fareActual ?? ride.amountDue?.payable ?? ride.fareEstimate;
}

function openNavigation(lat: number, lng: number, label: string) {
  const url = Platform.select({
    ios: `maps://app?daddr=${lat},${lng}&dirflg=d`,
    android: `google.navigation:q=${lat},${lng}`,
    default: `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`,
  });

  Linking.openURL(url as string).catch(() => {
    // Navigation app missing or the scheme is blocked — fall back to the web map.
    Linking.openURL(
      `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`
    ).catch(() => Alert.alert("Could not open navigation", `Head to ${label}.`));
  });
}

export default function DriverRideScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { token } = useAuth();
  const mapsClient = useMapsClient();
  const [ride, setRide] = useState<Ride | null>(null);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [polyline, setPolyline] = useState<string | null>(null);
  const routeFetchedFor = useRef<string | null>(null);


  const fetchRide = useCallback(async () => {
    try {
      // With the token: since November 2026 a ride is readable only by its parties
      // and an admin, and this read without one was answered with 401.
      const res = await authFetch(`${API_URL}/api/rides/${id}`);
      const json = await res.json();
      if (json.success) setRide(json.data);
    } finally {
      setLoading(false);
    }
  }, [id, token]);

  useEffect(() => { fetchRide(); }, [fetchRide]);

  // One Routes call per ride, never per refresh — the road does not change mid-trip
  // and each call is billable.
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
      .catch(() => setPolyline(null));
  }, [ride, mapsClient]);

  const advance = async () => {
    if (!ride) return;
    const action = NEXT_ACTION[ride.status];
    if (!action) return;

    setUpdating(true);
    try {
      const body: Record<string, unknown> = { status: action.next };
      // No fare is sent on completion: the server sets it, and a price from the
      // app was how a trip could be completed at R0.
      const res = await authFetch(`${API_URL}/api/rides/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? "Failed");
      await fetchRide();
      if (action.next === "COMPLETED") {
        // The fare, as the server priced it: "earned" was wrong, since the platform fee is owed on it.
        Alert.alert("Trip complete", `Fare ${rands(toCollect(ride))}, paid to you in cash.`, [
          { text: "Done", onPress: () => router.replace("/(tabs)") },
        ]);
      }
    } catch (e: unknown) {
      Alert.alert("Update failed", e instanceof Error ? e.message : "Try again");
    } finally {
      setUpdating(false);
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.container} edges={["bottom"]}>
        <View style={styles.pad} accessibilityLabel="Loading the ride" accessibilityRole="progressbar">
          <Skeleton height={64} rounded={radius.lg} />
          <Skeleton height={220} rounded={radius.lg} />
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
          body="It may have been cancelled. Check your connection and try again."
          action={{ title: "Back to the dashboard", onPress: () => router.replace("/(tabs)") }}
        />
      </SafeAreaView>
    );
  }

  const action = NEXT_ACTION[ride.status];
  const isDone = ride.status === "COMPLETED" || ride.status === "CANCELLED";
  const headingTo = ride.status === "IN_PROGRESS" ? "drop-off" : "pickup";

  const showMap = Boolean(ride.pickupLat && ride.dropoffLat && !isDone);
  return (
    <View style={styles.container}>
      {/* The job in hand is the map (round 3): the route behind everything, the job's cards
          frosted over it. A drawn town stands in once the trip is over. */}
      <View style={StyleSheet.absoluteFill}>
        {showMap ? (
          <RouteMap
            style={StyleSheet.absoluteFill}
            pickup={{ lat: ride.pickupLat, lng: ride.pickupLng }}
            dropoff={{ lat: ride.dropoffLat, lng: ride.dropoffLng }}
            polyline={polyline}
          />
        ) : (
          <MapCanvas />
        )}
      </View>
    <SafeAreaView style={{ flex: 1 }} edges={["bottom"]}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={[styles.pad, { paddingBottom: 140 }]}>
        <View style={styles.window} pointerEvents="none" />
        <SlideUp>
        <Card tone={isDone ? (ride.status === "COMPLETED" ? "brand" : "raised") : "ink"} style={[styles.status, !isDone && shadow.float]}>
          {!isDone ? <PulseDot tone="live" /> : null}
          <Text
            style={[styles.statusText, !isDone && { color: color.onInk }, ride.status === "CANCELLED" && { color: color.danger }]}
            accessibilityLiveRegion="polite"
            accessibilityRole="header"
          >
            {STATUS_LABEL[ride.status] ?? ride.status}
          </Text>
          <Text style={[type.amount, !isDone && { color: color.onInk }]}>{rands(toCollect(ride))}</Text>
        </Card>
        </SlideUp>

        {showMap ? (
          <Rise index={1}>
            {/* Before the trip starts the driver is heading to the customer; after it starts,
                to the destination. Outlined: the ink button below is the screen's main action. */}
            <Button
              title={`Navigate to the ${headingTo}`}
              icon="navigate"
              variant="outline"
              onPress={() =>
                ride.status === "IN_PROGRESS"
                  ? openNavigation(ride.dropoffLat, ride.dropoffLng, ride.dropoffAddress)
                  : openNavigation(ride.pickupLat, ride.pickupLng, ride.pickupAddress)
              }
            />
          </Rise>
        ) : null}

        <Rise index={2}>
        <FrostPanel>
          <Text style={styles.overline}>Customer</Text>
          <View style={styles.custRow}>
            <View style={styles.custAvatar}>
              <Text style={styles.custAvatarText}>{ride.customer.name.charAt(0).toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={type.heading}>{ride.customer.name}</Text>
              {ride.customer.phone ? <Text style={type.caption}>{maskPhone(ride.customer.phone)}</Text> : null}
            </View>
            {ride.customer.phone ? (
              // Grey, not ink: the ink button in the bottom bar is the screen's one main action.
              <IconButton icon="call" label={`Call ${ride.customer.name}`} variant="filled" onPress={() => Linking.openURL(`tel:${ride.customer.phone}`)} />
            ) : null}
          </View>
          <Button
            title="Report the customer"
            icon="flag-outline"
            variant="ghost"
            size="md"
            fullWidth={false}
            style={styles.report}
            onPress={() =>
              router.push({
                pathname: "/report",
                params: { kind: "ride", id: ride.id, side: "OPERATOR", about: ride.customer.name.split(" ")[0] },
              } as never)
            }
          />
        </FrostPanel>
        </Rise>

        <Rise index={3}>
          <RouteCard
            tone="frost"
            from={{ label: "Pickup", title: ride.pickupAddress, detail: ride.pickupNote ? `Note: ${ride.pickupNote}` : null }}
            to={{ label: "Drop-off", title: ride.dropoffAddress }}
            // Only what the server sent: the routed distance and minutes.
            times={ride.distanceKm > 0 && ride.durationMinutes ? {
              from: { value: `${ride.distanceKm.toFixed(1)} km`, label: "Distance" },
              to: { value: `about ${ride.durationMinutes} min`, label: "On the road" },
            } : null}
          />
        </Rise>

        <Rise index={4}>
        <FrostPanel>
          <KeyValue label="Fare" value={rands(toCollect(ride))} strong />
          <View style={styles.badges}>
            <Badge label={ride.paymentMethod === "CASH" ? "Collect cash" : ride.paymentMethod} tone="brand" />
            {(ride.passengers ?? 1) > 1 ? <Badge label={`${ride.passengers} people`} /> : null}
            {ride.amountDue && ride.amountDue.discount > 0 ? (
              <Badge label={`${ride.amountDue.discountPercent}% group discount, was ${rands(ride.amountDue.fare)}`} />
            ) : null}
          </View>
        </FrostPanel>
        </Rise>

        {isDone ? <Button title="Back to the dashboard" onPress={() => router.replace("/(tabs)")} /> : null}
      </ScrollView>

      {!isDone && action && (
        <BottomBar note={ride.status === "IN_PROGRESS" ? `Collect ${rands(toCollect(ride))} in cash before you complete.` : undefined}>
          <Button testID="ride-next" title={action.label} onPress={advance} loading={updating} />
        </BottomBar>
      )}
    </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: color.sunken },
  window: { height: 200 },
  pad: { padding: space.xl, gap: space.md },
  status: { flexDirection: "row", alignItems: "center", gap: space.md, borderRadius: radius.xl, padding: space.xl },
  statusText: { ...type.heading, flex: 1 },
  map: { height: 220, borderRadius: radius.xl },
  overline: { ...type.overline, marginBottom: space.xs },
  custRow: { flexDirection: "row", alignItems: "center", gap: space.md },
  custAvatar: {
    width: 48, height: 48, borderRadius: 24, backgroundColor: color.surface,
    alignItems: "center", justifyContent: "center",
  },
  custAvatarText: { fontSize: 18, fontWeight: "800", color: color.ink },
  report: { marginTop: space.sm, marginLeft: -space.md },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: space.sm, marginTop: space.sm },
});
