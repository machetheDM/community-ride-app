import React, { useState, useEffect, useCallback, useRef } from "react";
import { StyleSheet, ScrollView, RefreshControl, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useAuth } from "@/context/AuthContext";
import { API_URL } from "@/constants/api";
import { authFetch } from "@/lib/session";
import { RiderHome } from "@/components/RiderHome";
import { positionMessage, useReportPosition } from "@/hooks/useReportPosition";
import { color, space, rands, type } from "@/constants/theme";
import { Alert, Banner, Button, EmptyState, SectionHeader, Sheet } from "@/components/ui";
import { CurrentJob, HomeSkeleton, JobCard, OnlineSwitch, OperatorHeader, StatStrip } from "@/components/OperatorKit";

const RIDE_STAGE: Record<string, string> = {
  ACCEPTED: "Go to the pickup",
  DRIVER_ARRIVED: "Waiting at the pickup",
  IN_PROGRESS: "Trip in progress",
};

const VEHICLE_LABEL: Record<string, string> = {
  SEDAN: "Sedan", MINIVAN: "Minivan", BAKKIE: "Bakkie", SCOOTER: "Scooter", BICYCLE: "Bicycle",
};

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
  /** How many people; 1 for most rides (R1). */
  passengers?: number;
  /** For two or more: what the group discount would make it, worked out by the server. */
  groupDiscount?: { percent: number; payable: number } | null;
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

  const [accepting, setAccepting] = useState<string | null>(null);
  // A ride for two or more asks first whether to give the group discount (R1).
  const [choosing, setChoosing] = useState<AvailableRide | null>(null);

  const acceptRide = async (rideId: string, groupDiscount?: boolean) => {
    setAccepting(rideId);
    try {
      const res = await authFetch(`${API_URL}/api/rides/${rideId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        // A yes or no, never an amount: the size of the discount is the server's setting.
        body: JSON.stringify({ status: "ACCEPTED", ...(groupDiscount !== undefined ? { groupDiscount } : {}) }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? "Failed");
      setChoosing(null);
      router.push({ pathname: "/ride/[id]", params: { id: rideId } });
    } catch (e: unknown) {
      setChoosing(null);
      Alert.alert("Could not accept", e instanceof Error ? e.message : "Try again");
      void fetchRides();
    } finally {
      setAccepting(null);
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
        <HomeSkeleton />
      </SafeAreaView>
    );
  }

  const isOnline = driver?.isOnline ?? false;
  const firstName = (driver?.user.name ?? user?.name ?? "Driver").split(" ")[0];

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scroll}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={color.ink} />}
      >
        <OperatorHeader
          name={firstName}
          detail={driver?.vehicle ? `${driver.vehicle.color} ${driver.vehicle.make} ${driver.vehicle.model} · ${driver.vehicle.licensePlate}` : "Rides near you"}
          onProfile={() => router.push("/(tabs)/profile" as never)}
        />

        {!driver ? (
          <EmptyState
            icon="car-outline"
            title="Not a registered driver"
            body="This account is not set up as a driver yet. An admin registers drivers in the portal."
          />
        ) : (
          <>
            {!driver.isApproved ? (
              <Banner
                tone="warn"
                title="Waiting for approval"
                body="An admin checks your documents before you can take rides."
                style={styles.inset}
              />
            ) : null}

            <OnlineSwitch
              online={isOnline}
              busy={toggling}
              onToggle={toggleOnline}
              offlineHint="Go online to see ride requests near you."
              onlineHint="Ride requests near you show below"
              locationNote={locationNote}
            />

            <StatStrip
              items={[
                { label: "Rides", value: String(driver.totalRides ?? 0) },
                { label: "Rating", value: driver.rating ? driver.rating.toFixed(1) : "New" },
              ]}
            />

            {activeRide && (
              <>
                <SectionHeader title="Current trip" />
                <CurrentJob
                  stage={RIDE_STAGE[activeRide.status] ?? activeRide.status}
                  title={activeRide.customer.name}
                  detail={`To ${activeRide.dropoffAddress}`}
                  amount={rands(activeRide.fareEstimate)}
                  onPress={() => router.push({ pathname: "/ride/[id]", params: { id: activeRide.id } })}
                />
              </>
            )}

            <SectionHeader title="Ride requests" />
            {!isOnline ? (
              <EmptyState
                icon="moon-outline"
                title="You are offline"
                body="Customers cannot send you rides until you go online."
                compact
              />
            ) : rides.length === 0 ? (
              <EmptyState
                icon="radio-outline"
                title="Waiting for requests"
                body="New ride requests near you appear here by themselves. Keep the app open."
                compact
              />
            ) : (
              rides.map((ride) => (
                <JobCard
                  key={ride.id}
                  testID={`accept-${ride.id}`}
                  title={ride.pickupDistanceKm !== null ? `${ride.pickupDistanceKm} km to pickup` : "Nearby"}
                  subtitle={`${VEHICLE_LABEL[ride.vehicleType] ?? ride.vehicleType} · ${
                    (ride.passengers ?? 1) > 1 ? `${ride.passengers} people · ` : ""
                  }${Number(ride.distanceKm).toFixed(1)} km trip · cash`}
                  amount={rands(ride.fareEstimate)}
                  /* Suburbs only until the ride is accepted; the address comes with it (RD-7). */
                  stops={[
                    { label: "Pickup", text: ride.pickupArea ?? "Area shown once you accept" },
                    { label: "Drop-off", text: ride.dropoffArea ?? "Area shown once you accept" },
                  ]}
                  action={{
                    title: "Accept ride",
                    onPress: () => (ride.groupDiscount ? setChoosing(ride) : acceptRide(ride.id)),
                    loading: accepting === ride.id,
                    disabled: accepting !== null && accepting !== ride.id,
                  }}
                />
              ))
            )}
          </>
        )}
      </ScrollView>

      <Sheet
        visible={choosing !== null}
        title={choosing ? `A ride for ${choosing.passengers} people` : ""}
        onClose={() => setChoosing(null)}
        locked={accepting !== null}
        footer={
          choosing?.groupDiscount ? (
            <View style={{ gap: space.sm }}>
              <Button
                testID="accept-with-discount"
                title={`Give ${choosing.groupDiscount.percent}% off`}
                trailing={rands(choosing.groupDiscount.payable)}
                onPress={() => acceptRide(choosing.id, true)}
                loading={accepting === choosing.id}
              />
              <Button
                testID="accept-full-price"
                title="Accept at full price"
                trailing={rands(choosing.fareEstimate)}
                variant="outline"
                onPress={() => acceptRide(choosing.id, false)}
                disabled={accepting !== null}
              />
            </View>
          ) : null
        }
      >
        {choosing?.groupDiscount ? (
          <Text style={type.body}>
            {`${rands(choosing.fareEstimate)} is the fare for all ${choosing.passengers}. You can give them a ${choosing.groupDiscount.percent}% group discount: they pay you ${rands(choosing.groupDiscount.payable)} in cash, and our fee is on what they pay. They see the amount as soon as you accept.`}
          </Text>
        ) : null}
      </Sheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: color.surface },
  scroll: { paddingBottom: space.xxxl },
  inset: { marginHorizontal: space.xl, marginTop: space.lg },
});
