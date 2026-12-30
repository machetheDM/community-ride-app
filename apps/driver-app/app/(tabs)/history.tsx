import { useCallback, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { PageGround } from "@/components/brand/PageGround";
import { EmptyPicture } from "@/components/Picture";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/request";
import { useTabBarSpace } from "@/components/TabBar";
import { headline } from "@/constants/fonts";
import { color, radius, shadow, space, type, rands } from "@/constants/theme";
import { Badge, EmptyState, ErrorState, PageTitle, PressScale, Rise, SkeletonList } from "@/components/ui";

/** A ride as GET /api/rides lists it for its driver. */
interface Ride {
  id: string;
  status: string;
  dropoffAddress: string;
  pickupAddress: string;
  fareEstimate: number | string;
  fareActual: number | string | null;
  createdAt: string;
  completedAt: string | null;
}

/** An order as GET /api/orders lists it for the rider who delivered it. */
interface Order {
  id: string;
  status: string;
  deliveryAddress: string;
  createdAt: string;
  store: { name: string };
  deliveryFee: number | string;
  delivery: { id: string; status: string } | null;
}

interface Row {
  id: string;
  title: string;
  detail: string;
  when: string;
  amount: string | null;
  status: { label: string; tone: "brand" | "danger" | "neutral" | "warn" };
  open: () => void;
}

const RIDE_STATUS: Record<string, Row["status"]> = {
  COMPLETED: { label: "Completed", tone: "brand" },
  CANCELLED: { label: "Cancelled", tone: "danger" },
  ACCEPTED: { label: "In progress", tone: "warn" },
  DRIVER_ARRIVED: { label: "In progress", tone: "warn" },
  IN_PROGRESS: { label: "In progress", tone: "warn" },
  REQUESTED: { label: "Requested", tone: "neutral" },
};

const DELIVERY_STATUS: Record<string, Row["status"]> = {
  DELIVERED: { label: "Delivered", tone: "brand" },
  FAILED: { label: "Not delivered", tone: "danger" },
  ASSIGNED: { label: "In progress", tone: "warn" },
  PICKED_UP: { label: "In progress", tone: "warn" },
  EN_ROUTE: { label: "In progress", tone: "warn" },
};

const when = (iso: string) =>
  new Date(iso).toLocaleDateString("en-ZA", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/**
 * The operator's past work, from the server's own lists: a driver's rides, a rider's
 * deliveries. This tab used to render a hard-coded empty list, so it said "No trips yet"
 * to a driver who had just finished one.
 */
export default function HistoryScreen() {
  const router = useRouter();
  const { token, user } = useAuth();
  const isRider = user?.role === "RIDER";
  const [rows, setRows] = useState<Row[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const tabBar = useTabBarSpace();

  const load = useCallback(async () => {
    if (!token) return;
    if (isRider) {
      const res = await api<{ items: Order[] }>(token, "/api/orders?pageSize=50");
      if (res.ok && res.data) {
        setRows(
          res.data.items
            .filter((o) => o.delivery)
            .map((o) => ({
              id: o.id,
              title: o.store.name,
              detail: `To ${o.deliveryAddress}`,
              when: when(o.createdAt),
              amount: o.delivery!.status === "DELIVERED" ? rands(o.deliveryFee) : null,
              status: DELIVERY_STATUS[o.delivery!.status] ?? { label: o.delivery!.status, tone: "neutral" },
              open: () => router.push(`/delivery/${o.id}` as never),
            }))
        );
      }
      setError(res.ok ? null : res.error);
    } else {
      const res = await api<{ items: Ride[] }>(token, "/api/rides?pageSize=50");
      if (res.ok && res.data) {
        setRows(
          res.data.items.map((r) => ({
            id: r.id,
            title: r.dropoffAddress,
            detail: `From ${r.pickupAddress}`,
            when: when(r.completedAt ?? r.createdAt),
            amount: r.status === "COMPLETED" ? rands(r.fareActual ?? r.fareEstimate) : null,
            status: RIDE_STATUS[r.status] ?? { label: r.status, tone: "neutral" },
            open: () => router.push({ pathname: "/ride/[id]", params: { id: r.id } }),
          }))
        );
      }
      setError(res.ok ? null : res.error);
    }
    setLoaded(true);
  }, [token, isRider, router]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <PageGround scene="road" />
      <PageTitle title="History" titleStyle={headline} subtitle={isRider ? "Deliveries you have taken" : "Rides you have taken"} />
      {!loaded ? (
        <SkeletonList rows={5} avatar={false} />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(r) => r.id}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={color.ink} />}
          contentContainerStyle={{ flexGrow: 1, paddingBottom: tabBar }}
          ListEmptyComponent={
            error ? (
              <ErrorState message={error} onRetry={refresh} />
            ) : (
              <EmptyState
                icon="time-outline"
                art={<EmptyPicture name={isRider ? "vehicleScooter" : "vehicleSedan"} />}
                title={isRider ? "No deliveries yet" : "No rides yet"}
                body={isRider ? "Deliveries you take show here, with how they ended." : "Rides you accept show here, with what each paid."}
              />
            )
          }
          renderItem={({ item, index }) => (
            <Rise index={Math.min(index, 6)}>
            <PressScale
              style={styles.row}
              onPress={item.open}
              accessibilityRole="button"
              accessibilityLabel={`${item.title}. ${item.status.label}. ${item.when}${item.amount ? `. ${item.amount}` : ""}`}
            >
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={type.bodyStrong} numberOfLines={1}>{item.title}</Text>
                <Text style={type.caption} numberOfLines={1}>{item.detail}</Text>
                <View style={styles.meta}>
                  <Badge label={item.status.label} tone={item.status.tone} />
                  <Text style={type.caption}>{item.when}</Text>
                </View>
              </View>
              {item.amount ? <Text style={type.amount}>{item.amount}</Text> : null}
            </PressScale>
            </Rise>
          )}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: color.surface },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    marginHorizontal: space.xl,
    marginTop: space.md,
    padding: space.lg,
    backgroundColor: color.canvas,
    borderRadius: radius.xl,
    ...shadow.card,
  },
  meta: { flexDirection: "row", alignItems: "center", gap: space.sm, marginTop: space.xs },
});
