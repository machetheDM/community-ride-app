import React, { useState, useEffect, useCallback, useRef } from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { RouteMap } from "@ride/maps-service/native";
import { PageGround } from "@/components/brand/PageGround";
import { useAuth } from "@/context/AuthContext";
import { useJobFee } from "@/hooks/useJobFee";
import { useMapsClient } from "@/hooks/useMapsClient";
import { API_URL } from "@/constants/api";
import { VEHICLE_PICTURE } from "@/constants/pictures";
import { count } from "@/lib/count";
import { openNavigation } from "@/lib/request";
import { authFetch } from "@/lib/session";
import { CashLine, DoneScreen, DoorNote, GoButton, JobHeading, JobPerson, JobScreen, StopStrip } from "@/components/JobKit";
import { Facts, StopLine } from "@/components/OperatorKit";
import { PersonActions } from "@/components/PersonActions";
import { color, radius, space, type, rands } from "@/constants/theme";
import { Alert, EmptyState, MapCanvas, Skeleton } from "@/components/ui";

/** Each status the driver acts on: where they are on the strip, what to do, and the one button. */
const STEP: Record<string, { at: 0 | 1 | 2; title: string; button: string; icon: "arrow-forward" | "play" | "checkmark"; next: string }> = {
  ACCEPTED: { at: 0, title: "Go to the pickup", button: "I have arrived", icon: "checkmark", next: "DRIVER_ARRIVED" },
  DRIVER_ARRIVED: { at: 0, title: "Wait at the pickup", button: "Start the trip", icon: "play", next: "IN_PROGRESS" },
  IN_PROGRESS: { at: 1, title: "Drive to the drop-off", button: "Complete the trip", icon: "checkmark", next: "COMPLETED" },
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

/** What to collect: the final fare once completed, else the amount after any group discount. */
function toCollect(ride: Ride): number {
  return ride.fareActual ?? ride.amountDue?.payable ?? ride.fareEstimate;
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
  const done = ride?.status === "COMPLETED";
  const fee = useJobFee(token, "RIDE", ride?.id, done);

  const fetchRide = useCallback(async () => {
    // The saved sign-in is still being read: asking now answers 401 and reads as "could not open".
    if (!token) return;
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
    const step = STEP[ride.status];
    if (!step) return;

    setUpdating(true);
    try {
      const body: Record<string, unknown> = { status: step.next };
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
    } catch (e: unknown) {
      Alert.alert("Update failed", e instanceof Error ? e.message : "Try again");
    } finally {
      setUpdating(false);
    }
  };

  const home = () => router.replace("/(tabs)");

  if (loading) {
    return (
      <SafeAreaView style={styles.blank}>
        <PageGround scene="road" />
        <View style={styles.pad} accessibilityLabel="Loading the ride" accessibilityRole="progressbar">
          <Skeleton height={280} rounded={radius.xl} />
          <Skeleton height={64} rounded={radius.xl} />
          <Skeleton height={120} rounded={radius.xl} />
        </View>
      </SafeAreaView>
    );
  }

  if (!ride) {
    return (
      <SafeAreaView style={styles.blank}>
        <PageGround scene="road" />
        <EmptyState
          icon="car-outline"
          tone="danger"
          title="Could not open this ride"
          body="It may have been cancelled. Check your connection and try again."
          action={{ title: "Back to home", onPress: home }}
        />
      </SafeAreaView>
    );
  }

  const firstName = ride.customer.name.split(" ")[0];
  const people = <PersonActions job="ride" id={ride.id} about="CUSTOMER" name={firstName} onBlocked={fetchRide} />;
  const discount = ride.amountDue && ride.amountDue.discount > 0 ? ride.amountDue : null;

  if (done) {
    const paid = Number(toCollect(ride));
    return (
      <DoneScreen
        picture={VEHICLE_PICTURE[ride.vehicleType] ?? "vehicleSedan"}
        title="Trip done"
        detail={`${firstName} is at ${ride.dropoffAddress}.`}
        rows={[
          { label: "The passenger pays you", value: rands(paid) },
          ...(fee === null ? [] : [
            { label: "Our fee, added to what you owe", value: rands(fee) },
            { label: "You keep", value: rands(paid - fee) },
          ]),
        ]}
        action="Back to home"
        onAction={home}
      >
        {people}
      </DoneScreen>
    );
  }

  const step = STEP[ride.status];
  const toDropoff = ride.status === "IN_PROGRESS";
  const target = toDropoff
    ? { lat: ride.dropoffLat, lng: ride.dropoffLng, label: ride.dropoffAddress }
    : { lat: ride.pickupLat, lng: ride.pickupLng, label: ride.pickupAddress };

  return (
    <JobScreen
      onBack={() => (router.canGoBack() ? router.back() : home())}
      // Before the trip starts the driver is heading to the customer; after it starts, to the destination.
      onDirections={step ? () => openNavigation(target) : undefined}
      map={step && ride.pickupLat && ride.dropoffLat ? (
        <RouteMap
          style={StyleSheet.absoluteFill}
          pickup={{ lat: ride.pickupLat, lng: ride.pickupLng }}
          dropoff={{ lat: ride.dropoffLat, lng: ride.dropoffLng }}
          polyline={polyline}
        />
      ) : <MapCanvas />}
      footer={step ? (
        <>
          {toDropoff ? <Text style={styles.footNote}>{`Collect ${rands(toCollect(ride))} in cash before you complete.`}</Text> : null}
          <GoButton testID="ride-next" title={step.button} icon={step.icon} onPress={advance} loading={updating} />
        </>
      ) : <GoButton title="Back to home" onPress={home} />}
    >
      {step ? <StopStrip stops={["Pickup", "On the trip", "Drop-off"]} at={step.at} picture={VEHICLE_PICTURE[ride.vehicleType] ?? "vehicleSedan"} /> : null}
      <JobHeading
        title={step ? step.title : ride.status === "CANCELLED" ? "Ride cancelled" : ride.status}
        detail={step ? target.label : "You do not need to do anything."}
      />
      {step && !toDropoff && ride.pickupNote ? <DoorNote text={ride.pickupNote} /> : null}
      {step ? (
        <>
          <JobPerson face={{ job: "RIDE", id: ride.id }} name={ride.customer.name} detail={count(ride.passengers ?? 1, "passenger")} onCall={ride.customer.phone ? () => void Linking.openURL(`tel:${ride.customer.phone}`) : undefined} />
          <CashLine
            label={ride.paymentMethod === "CASH" ? "Collect in cash" : ride.paymentMethod}
            detail={discount ? `${discount.discountPercent}% group discount, was ${rands(discount.fare)}` : undefined}
            amount={rands(toCollect(ride))}
          />
        </>
      ) : null}
      <View>
        <StopLine stops={[{ label: "Pickup", text: ride.pickupAddress }, { label: "Drop-off", text: ride.dropoffAddress }]} />
        {/* Only what the server sent: the routed distance and minutes. */}
        {ride.distanceKm > 0 && ride.durationMinutes ? (
          <Facts facts={[{ text: `${ride.distanceKm.toFixed(1)} km` }, { icon: "time-outline", text: `about ${ride.durationMinutes} min` }]} />
        ) : null}
      </View>
      {people}
    </JobScreen>
  );
}

const styles = StyleSheet.create({
  blank: { flex: 1, backgroundColor: color.surface },
  pad: { padding: space.xl, gap: space.md },
  footNote: { ...type.caption, fontSize: 13, textAlign: "center", marginBottom: space.xs },
});
