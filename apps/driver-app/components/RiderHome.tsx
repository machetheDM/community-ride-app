import React, { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/request";
import { positionMessage, useReportPosition } from "@/hooks/useReportPosition";
import { color, space, rands } from "@/constants/theme";
import { Alert, Banner, EmptyState, SectionHeader } from "@/components/ui";
import { CurrentJob, HomeSkeleton, JobCard, OnlineSwitch, OperatorHeader, StatStrip } from "@/components/OperatorKit";

interface RiderProfile {
  id: string;
  isOnline: boolean;
  isApproved: boolean;
  rating: number;
  totalDeliveries: number;
  user: { name: string };
  vehicle: { type: string; make: string; model: string; color: string; licensePlate: string; isApproved: boolean } | null;
}

/** A waiting delivery: the store, a suburb and distances. Nothing about the customer until it is accepted. */
interface AvailableDelivery {
  id: string;
  orderStatus: string;
  store: { name: string; address: string; complex: string | null };
  distanceToStoreKm: number;
  dropoffArea: string | null;
  storeToDropoffKm: number | null;
  itemCount: number;
  deliveryFee: string | number;
}

interface MyOrder {
  id: string;
  status: string;
  deliveryAddress: string;
  store: { name: string };
  delivery: { id: string; status: string } | null;
}

const ACTIVE = ["ASSIGNED", "PICKED_UP", "EN_ROUTE"];

const JOB_STAGE: Record<string, string> = {
  ASSIGNED: "Go to the store",
  PICKED_UP: "Collected",
  EN_ROUTE: "On the way to the customer",
};

/** What the store has done with the order, so a rider knows whether it will be waiting for them. */
const STORE_STAGE: Record<string, string> = {
  CONFIRMED: "Store has accepted it",
  PREPARING: "Being prepared",
  READY_FOR_PICKUP: "Ready to collect",
};

/**
 * The scooter rider's home (docs/PLAN.md Phase 2.3): go online, see deliveries
 * near you, take one. Shown in place of the driver's dashboard when the signed-in
 * operator is a rider.
 */
export function RiderHome() {
  const router = useRouter();
  const { user, token } = useAuth();
  const [rider, setRider] = useState<RiderProfile | null>(null);
  const [jobs, setJobs] = useState<AvailableDelivery[]>([]);
  const [active, setActive] = useState<MyOrder | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [accepting, setAccepting] = useState<string | null>(null);

  const online = Boolean(rider?.isOnline);
  const { state: positionState } = useReportPosition("/api/riders/me", token, online);

  const loadRider = useCallback(async () => {
    const res = await api<RiderProfile>(token, "/api/riders/me");
    setRider(res.ok ? res.data : null);
    return res.ok ? res.data : null;
  }, [token]);

  const loadWork = useCallback(
    async (isOnline: boolean) => {
      const mine = await api<{ items: MyOrder[] }>(token, "/api/orders?pageSize=20");
      const current = mine.data?.items.find((o) => o.delivery && ACTIVE.includes(o.delivery.status)) ?? null;
      setActive(current);

      if (!isOnline || current) {
        setJobs([]);
        setNotice(null);
        return;
      }
      const list = await api<AvailableDelivery[]>(token, "/api/deliveries/available");
      setJobs(list.ok ? (list.data ?? []) : []);
      // 403 and 409 carry the reason (not approved yet, no location yet); show it as it is.
      setNotice(list.ok ? null : list.error);
    },
    [token]
  );

  const loadAll = useCallback(async () => {
    const profile = await loadRider();
    await loadWork(Boolean(profile?.isOnline));
    setLoading(false);
  }, [loadRider, loadWork]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Refresh while online. A push arrives when a store confirms an order nearby;
  // this covers a phone with notifications off.
  useEffect(() => {
    if (!online) return;
    const timer = setInterval(() => void loadWork(true), 8000);
    return () => clearInterval(timer);
  }, [online, loadWork]);

  const toggleOnline = async (value: boolean) => {
    if (!rider) return;
    setToggling(true);
    const res = await api<RiderProfile>(token, "/api/riders/me", { method: "PATCH", body: { isOnline: value } });
    setToggling(false);
    if (!res.ok || !res.data) {
      Alert.alert(value ? "You cannot go online yet" : "Could not go offline", res.error ?? "Try again.");
      return;
    }
    setRider(res.data);
    await loadWork(res.data.isOnline);
  };

  const accept = async (deliveryId: string) => {
    setAccepting(deliveryId);
    const res = await api<{ id: string }>(token, `/api/deliveries/${deliveryId}/accept`, { method: "POST" });
    setAccepting(null);
    if (!res.ok || !res.data) {
      Alert.alert("Could not take this delivery", res.error ?? "Try again.");
      await loadWork(true);
      return;
    }
    // Cast: expo-router's generated route types are a local, uncommitted file.
    router.push(`/delivery/${res.data.id}` as never);
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <HomeSkeleton />
      </SafeAreaView>
    );
  }

  const locationNote = online ? positionMessage(positionState) : null;
  const firstName = (rider?.user.name ?? user?.name ?? "Rider").split(" ")[0];

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScrollView
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            tintColor={color.ink}
            onRefresh={async () => {
              setRefreshing(true);
              await loadAll();
              setRefreshing(false);
            }}
          />
        }
        contentContainerStyle={styles.scroll}
      >
        <OperatorHeader
          name={firstName}
          detail={
            rider?.vehicle
              ? `${rider.vehicle.color} ${rider.vehicle.make} ${rider.vehicle.model} · ${rider.vehicle.licensePlate}`
              : "Scooter deliveries"
          }
          onProfile={() => router.push("/(tabs)/profile" as never)}
        />

        {!rider ? (
          <EmptyState
            icon="bicycle-outline"
            title="No rider profile yet"
            body="This number is not registered as a scooter rider. Ask the platform admin to set you up."
          />
        ) : (
          <>
            <OnlineSwitch
              online={online}
              busy={toggling}
              onToggle={toggleOnline}
              offlineHint="Go online to see deliveries from stores near you."
              onlineHint="Deliveries within 10 km show below"
              locationNote={locationNote}
            />

            <StatStrip
              items={[
                { label: "Delivered", value: String(rider.totalDeliveries ?? 0) },
                { label: "Rating", value: rider.rating ? rider.rating.toFixed(1) : "New" },
              ]}
            />

            {active?.delivery ? (
              <>
                <SectionHeader title="Your delivery" />
                <CurrentJob
                  stage={JOB_STAGE[active.delivery.status] ?? active.delivery.status}
                  title={active.store.name}
                  detail={`To ${active.deliveryAddress}`}
                  onPress={() => router.push(`/delivery/${active.id}` as never)}
                />
              </>
            ) : online ? (
              <>
                <SectionHeader title="Deliveries near you" />
                {notice ? (
                  <Banner tone="warn" title="You cannot take deliveries yet" body={notice} style={styles.inset} />
                ) : jobs.length === 0 ? (
                  <EmptyState
                    icon="cube-outline"
                    title="Nothing waiting right now"
                    body="New deliveries within 10 km appear here, and you get a notification when a store confirms one."
                    compact
                  />
                ) : (
                  jobs.map((job) => (
                    <JobCard
                      key={job.id}
                      testID={`take-${job.id}`}
                      title={job.store.name}
                      subtitle={`${job.distanceToStoreKm} km to the store`}
                      amount={rands(job.deliveryFee)}
                      stops={[
                        { label: "Collect", text: `${job.store.complex ? `${job.store.complex} · ` : ""}${job.store.address}` },
                        {
                          label: "Deliver",
                          text: `${job.dropoffArea ?? "Area shown once you take it"}${job.storeToDropoffKm !== null ? ` · about ${job.storeToDropoffKm} km` : ""}`,
                        },
                      ]}
                      facts={[
                        `${job.itemCount} item${job.itemCount === 1 ? "" : "s"}`,
                        STORE_STAGE[job.orderStatus] ?? job.orderStatus,
                      ]}
                      action={{
                        title: "Take this delivery",
                        onPress: () => accept(job.id),
                        loading: accepting === job.id,
                        disabled: accepting !== null && accepting !== job.id,
                      }}
                    />
                  ))
                )}
              </>
            ) : (
              <View style={styles.offline}>
                <EmptyState
                  icon="moon-outline"
                  title="You are offline"
                  body="Stores cannot send you deliveries until you go online. Your earnings and past deliveries are in the tabs below."
                  compact
                />
              </View>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: color.surface },
  scroll: { paddingBottom: space.xxxl },
  inset: { marginHorizontal: space.xl },
  offline: { marginTop: space.lg },
});
