import React, { useState, useEffect, useCallback } from "react";
import { View, Text, StyleSheet, FlatList, Pressable, RefreshControl, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useAuth } from "@/context/AuthContext";
import { API_URL } from "@/constants/api";
import { authFetch } from "@/lib/session";
import { color, radius, size, space, type, rands, shadow } from "@/constants/theme";
import { Badge, EmptyState, PageTitle, Rise, SkeletonList } from "@/components/ui";

const STATUS_TABS = [
  { key: "ALL", label: "All" },
  { key: "PENDING,CONFIRMED,PREPARING,READY_FOR_PICKUP,OUT_FOR_DELIVERY", label: "Active" },
  { key: "DELIVERED", label: "Delivered" },
  { key: "CANCELLED", label: "Cancelled" },
];

type Tone = "info" | "brand" | "warn" | "danger" | "neutral";
const STATUS_META: Record<string, { label: string; tone: Tone }> = {
  PENDING:          { label: "Waiting for the store", tone: "info" },
  CONFIRMED:        { label: "Accepted",              tone: "info" },
  PREPARING:        { label: "Being prepared",        tone: "brand" },
  READY_FOR_PICKUP: { label: "Ready for a rider",     tone: "warn" },
  OUT_FOR_DELIVERY: { label: "On the way",            tone: "warn" },
  DELIVERED:        { label: "Delivered",             tone: "brand" },
  CANCELLED:        { label: "Cancelled",             tone: "danger" },
};

interface OrderItem {
  id: string;
  quantity: number;
  unitPrice: string;
  product: { id: string; name: string };
}

interface Order {
  id: string;
  status: string;
  total: string;
  subtotal: string;
  deliveryFee: string;
  createdAt: string;
  store: { id: string; name: string; address: string };
  items: OrderItem[];
}

export default function OrdersScreen() {
  const router = useRouter();
  const { token } = useAuth();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState(0);

  const fetchOrders = useCallback(async (isRefresh = false) => {
    if (!token) { setLoading(false); return; }
    if (isRefresh) setRefreshing(true); else setLoading(true);
    try {
      const tabKey = STATUS_TABS[activeTab].key;
      const params = tabKey !== "ALL" ? `?status=${tabKey.split(",")[0]}` : "";
      const res = await authFetch(`${API_URL}/api/orders${params}`, {
      });
      const json = await res.json();
      if (json.success) {
        const allOrders: Order[] = json.data.items;
        if (tabKey === "ALL") {
          setOrders(allOrders);
        } else {
          const validStatuses = tabKey.split(",");
          setOrders(allOrders.filter((o) => validStatuses.includes(o.status)));
        }
      }
    } catch {
      setOrders([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [token, activeTab]);

  useEffect(() => { fetchOrders(); }, [fetchOrders]);

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleDateString("en-ZA", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

  const renderOrder = ({ item, index }: { item: Order; index: number }) => {
    const meta = STATUS_META[item.status] ?? { label: item.status, tone: "neutral" as const };
    const itemSummary = item.items.slice(0, 2).map((i) => `${i.quantity}× ${i.product.name}`).join(", ");
    const extra = item.items.length > 2 ? ` +${item.items.length - 2} more` : "";

    return (
      <Rise index={Math.min(index, 6)}>
      <Pressable
        style={({ pressed }) => [styles.card, pressed && styles.pressed]}
        // Cast like the other pushes in this app: expo-router's generated route
        // types are a local, uncommitted file and go stale when a screen is added.
        onPress={() => router.push(`/order/${item.id}` as never)}
        accessibilityRole="button"
        accessibilityLabel={`${item.store.name}, ${meta.label}, ${rands(item.total)}`}
      >
        <View style={styles.cardTop}>
          <View style={styles.storeLogoBox}>
            <Text style={styles.storeLogoText}>{item.store.name.charAt(0).toUpperCase()}</Text>
          </View>
          <View style={styles.cardMain}>
            <Text style={type.bodyStrong} numberOfLines={1}>{item.store.name}</Text>
            <Text style={type.caption}>{formatDate(item.createdAt)}</Text>
          </View>
          <Text style={type.amount}>{rands(item.total)}</Text>
        </View>
        <Text style={[type.caption, { color: color.ink2 }]} numberOfLines={1}>{itemSummary}{extra}</Text>
        <View style={styles.cardFooter}>
          <Badge label={meta.label} tone={meta.tone} dot />
          <Ionicons name="chevron-forward" size={18} color={color.subtle} />
        </View>
      </Pressable>
      </Rise>
    );
  };

  const filtered = STATUS_TABS[activeTab].key !== "ALL";

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <PageTitle title="Orders" />

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.tabScroll}
        contentContainerStyle={styles.tabs}
        accessibilityRole="tablist"
      >
        {STATUS_TABS.map((tab, idx) => (
          <Pressable
            key={tab.key}
            style={[styles.tab, activeTab === idx && styles.tabActive]}
            onPress={() => setActiveTab(idx)}
            accessibilityRole="tab"
            accessibilityState={{ selected: activeTab === idx }}
          >
            <Text style={[styles.tabText, activeTab === idx && styles.tabTextActive]}>{tab.label}</Text>
          </Pressable>
        ))}
      </ScrollView>

      {loading && !refreshing ? (
        <SkeletonList rows={4} />
      ) : (
        <FlatList
          data={orders}
          keyExtractor={(item) => item.id}
          renderItem={renderOrder}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => fetchOrders(true)} tintColor={color.ink} />
          }
          ListEmptyComponent={
            <EmptyState
              icon="bag-handle-outline"
              title={filtered ? `No ${STATUS_TABS[activeTab].label.toLowerCase()} orders` : "No orders yet"}
              body={filtered ? "Orders in this state show here." : "Order from a store near you and follow it here, from the kitchen to your door."}
              action={filtered ? undefined : { title: "Browse stores", onPress: () => router.push("/(tabs)/stores" as never) }}
            />
          }
          contentContainerStyle={{ flexGrow: 1, paddingTop: space.sm, paddingBottom: space.xxl }}
          showsVerticalScrollIndicator={false}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: color.surface },
  tabScroll: { flexGrow: 0 },
  tabs: { paddingHorizontal: space.xl, paddingVertical: space.sm, gap: space.sm },
  tab: {
    paddingHorizontal: space.lg, height: 44, justifyContent: "center", borderRadius: radius.pill,
    backgroundColor: color.canvas,
  },
  tabActive: { backgroundColor: color.ink },
  tabText: { fontSize: 14, color: color.ink2, fontWeight: "600" },
  tabTextActive: { color: color.onInk, fontWeight: "700" },
  card: {
    marginHorizontal: space.xl, marginTop: space.md, backgroundColor: color.canvas,
    borderRadius: radius.xl, padding: space.lg, gap: space.sm, ...shadow.card,
  },
  pressed: { backgroundColor: color.surface },
  cardTop: { flexDirection: "row", alignItems: "center", gap: space.md },
  storeLogoBox: {
    width: size.avatar, height: size.avatar, borderRadius: radius.md, backgroundColor: color.brandSoft,
    alignItems: "center", justifyContent: "center",
  },
  storeLogoText: { fontSize: 16, fontWeight: "800", color: color.brand },
  cardMain: { flex: 1 },
  cardFooter: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
});
