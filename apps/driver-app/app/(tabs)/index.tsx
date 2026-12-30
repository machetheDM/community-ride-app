import React, { useState, useEffect, useCallback, useRef } from "react";
import { StyleSheet, ScrollView, RefreshControl, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { OnGround } from "@/components/brand/PageGround";
import { useAuth } from "@/context/AuthContext";
import { useServices } from "@/context/ServicesContext";
import { API_URL } from "@/constants/api";
import { count } from "@/lib/count";
import { api } from "@/lib/request";
import { authFetch } from "@/lib/session";
import { useEarnings } from "@/hooks/useEarnings";
import { useLightStatusBar } from "@/hooks/useStatusBar";
import { VEHICLE_PICTURE } from "@/constants/pictures";
import { useTabBarSpace } from "@/components/TabBar";
import { RiderHome } from "@/components/RiderHome";
import { positionMessage, useReportPosition } from "@/hooks/useReportPosition";
import { color, space, rands, type } from "@/constants/theme";
import { Alert, Button, EmptyState, Sheet } from "@/components/ui";
import { CurrentJob, HomeNote, HomeSkeleton, HomeTop, JobCard, OnlineSwitch, OperatorHeader, Quiet, TodayHero, WorkHeading } from "@/components/OperatorKit";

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
  user: { name: string };
  vehicle: { type: string; make: string; model: string; color: string; licensePlate: string } | null;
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
  customer: { name: string };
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
  const { rides: ridesOpen } = useServices();
  const [driver, setDriver] = useState<DriverProfile | null>(null);
  const [rides, setRides] = useState<AvailableRide[]>([]);
  const [activeRide, setActiveRide] = useState<ActiveRide | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [toggling, setToggling] = useState(false);
  const { earnings, reload: reloadEarnings } = useEarnings(token);
  const tabBar = useTabBarSpace();
  useLightStatusBar();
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
    // No token yet: the saved sign-in is still being read, and an empty answer is not "no profile".
    if (!token) return;
    await Promise.all([fetchDriver(), fetchRides(), reloadEarnings()]);
    setLoading(false);
  }, [token, fetchDriver, fetchRides, reloadEarnings]);

  // On every return as well: a trip just finished changes today's money and the job in hand.
  useFocusEffect(useCallback(() => { void loadAll(); }, [loadAll]));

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
    const res = await api<DriverProfile>(token, "/api/drivers/me", { method: "PATCH", body: { isOnline: value } });
    setToggling(false);
    // The server says who may work: a joining fee not yet paid, or no approval. Until 28 December
    // 2026 this screen showed "online" whatever it answered, and no request ever came.
    if (!res.ok) {
      Alert.alert(value ? "You cannot go online yet" : "Could not go offline", res.error ?? "Try again.");
      return;
    }
    setDriver({ ...driver, isOnline: value });
    if (value) void fetchRides();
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
    return <View style={styles.container}><HomeSkeleton /></View>;
  }

  const isOnline = driver?.isOnline ?? false;
  const firstName = (driver?.user.name ?? user?.name ?? "Driver").split(" ")[0];
  const vehicle = driver?.vehicle;

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <OnGround scene="road">
      <ScrollView
        style={styles.scroll}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: tabBar }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={color.live} colors={[color.brand]} />}
      >
        <HomeTop>
          <OperatorHeader
            name={firstName}
            detail={vehicle ? `${vehicle.color} ${vehicle.make} ${vehicle.model} · ${vehicle.licensePlate}` : "Rides near you"}
            onHelp={() => router.push("/help" as never)}
          />
          {driver ? (
            <>
              <OnlineSwitch online={isOnline} busy={toggling} onToggle={toggleOnline} onlineHint="Ride requests show below" />
              <TodayHero
                figure={earnings ? rands(earnings.today.amount) : "…"}
                detail={`${earnings ? `${count(earnings.today.jobs, "job")} · ` : ""}${driver.rating ? `rated ${driver.rating.toFixed(1)}` : "not rated yet"}`}
                picture={VEHICLE_PICTURE[vehicle?.type ?? ""] ?? "vehicleSedan"}
                resting={!isOnline}
              />
            </>
          ) : null}
        </HomeTop>

        {!driver ? (
          <EmptyState
            icon="car-outline"
            title="Not a registered driver"
            body="This account is not set up as a driver yet. An admin registers drivers in the portal."
          />
        ) : (
          <>
            {!driver.isApproved ? (
              <HomeNote title="Waiting for approval" body="An admin checks your documents before you can take rides." />
            ) : null}
            {!ridesOpen ? (
              <HomeNote title="Rides are not open yet" body="Customers can order deliveries for now. Your account stays as it is, and requests show here once rides open." />
            ) : null}
            {locationNote ? <HomeNote title="No location" body={locationNote} /> : null}

            {activeRide && (
              <>
                <WorkHeading title="Your trip now" />
                <CurrentJob
                  stage={RIDE_STAGE[activeRide.status] ?? activeRide.status}
                  title={activeRide.customer.name}
                  detail={`To ${activeRide.dropoffAddress}`}
                  amount={rands(activeRide.fareEstimate)}
                  onPress={() => router.push({ pathname: "/ride/[id]", params: { id: activeRide.id } })}
                />
              </>
            )}

            {!isOnline ? (
              <>
                <WorkHeading title="Not working right now" />
                <Quiet picture="cash" title="Go online to see ride requests" body="Customers cannot send you rides until you do." />
              </>
            ) : (
              <>
                <WorkHeading title="Ride requests" aside={rides.length > 0 ? `${rides.length} near you` : undefined} />
                {rides.length === 0 ? (
                  <Quiet
                    picture={VEHICLE_PICTURE[vehicle?.type ?? ""] ?? "vehicleSedan"}
                    title="Waiting for requests"
                    body="New ones near you show here by themselves. Keep the app open."
                  />
                ) : (
                  rides.map((ride, i) => (
                    <JobCard
                      key={ride.id}
                      index={i}
                      testID={`accept-${ride.id}`}
                      title={ride.pickupDistanceKm !== null ? `${ride.pickupDistanceKm} km to pickup` : "Nearby"}
                      subtitle={`${Number(ride.distanceKm).toFixed(1)} km trip`}
                      amount={rands(ride.fareEstimate)}
                      /* Suburbs only until the ride is accepted; the address comes with it (RD-7). */
                      stops={[
                        { label: "Pickup", text: ride.pickupArea ?? "Area shown once you accept" },
                        { label: "Drop-off", text: ride.dropoffArea ?? "Area shown once you accept" },
                      ]}
                      facts={[
                        { icon: "person-outline", text: count(ride.passengers ?? 1, "person", "people") },
                        { text: VEHICLE_LABEL[ride.vehicleType] ?? ride.vehicleType },
                        { icon: "cash-outline", text: "Cash" },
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
          </>
        )}
      </ScrollView>
      </OnGround>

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
  container: { flex: 1, backgroundColor: color.deep },
  scroll: { flex: 1 },
});
