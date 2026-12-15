import React, { useState, useEffect, useCallback } from "react";
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity,
  RefreshControl, ActivityIndicator, ScrollView,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useAuth } from "@/context/AuthContext";
import { API_URL } from "@/constants/api";
import { authFetch } from "@/lib/session";

const STATUS_TABS = [
  { key: "ALL", label: "All" },
  { key: "PENDING,CONFIRMED,PREPARING,READY_FOR_PICKUP,OUT_FOR_DELIVERY", label: "Active" },
  { key: "DELIVERED", label: "Delivered" },
  { key: "CANCELLED", label: "Cancelled" },
];

const STATUS_META: Record<string, { label: string; color: string; bg: string }> = {
  PENDING:           { label: "Pending",        color: "#1F5FBF", bg: "#1F5FBF14" },
  CONFIRMED:         { label: "Confirmed",       color: "#5B4BC4", bg: "#5B4BC414" },
  PREPARING:         { label: "Preparing",       color: "#0B6B4B", bg: "#0B6B4B14" },
  READY_FOR_PICKUP:  { label: "Ready",           color: "#B54708", bg: "#B5470814" },
  OUT_FOR_DELIVERY:  { label: "On the way",      color: "#B54708", bg: "#B5470814" },
  DELIVERED:         { label: "Delivered",       color: "#0B6B4B", bg: "#0B6B4B14" },
  CANCELLED:         { label: "Cancelled",       color: "#B42318", bg: "#B4231814" },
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

  const formatDate = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleDateString("en-ZA", { day: "numeric", month: "short", year: "numeric" });
  };

  const renderOrder = ({ item }: { item: Order }) => {
    const meta = STATUS_META[item.status] ?? { label: item.status, color: "#6E6F6C", bg: "#6E6F6C14" };
    const itemSummary = item.items.slice(0, 2).map((i) => `${i.quantity}× ${i.product.name}`).join(", ");
    const extra = item.items.length > 2 ? ` +${item.items.length - 2} more` : "";

    return (
      <TouchableOpacity
        style={styles.card}
        activeOpacity={0.8}
        // Cast like the other pushes in this app: expo-router's generated route
        // types are a local, uncommitted file and go stale when a screen is added.
        onPress={() => router.push(`/order/${item.id}` as never)}
      >
        <View style={styles.cardTop}>
          <View style={styles.storeLogoBox}>
            <Text style={styles.storeLogoText}>{item.store.name.charAt(0).toUpperCase()}</Text>
          </View>
          <View style={styles.cardMain}>
            <Text style={styles.storeName} numberOfLines={1}>{item.store.name}</Text>
            <Text style={styles.orderDate}>{formatDate(item.createdAt)}</Text>
          </View>
          <View style={[styles.statusBadge, { backgroundColor: meta.bg }]}>
            <Text style={[styles.statusText, { color: meta.color }]}>{meta.label}</Text>
          </View>
        </View>

        <Text style={styles.itemSummary} numberOfLines={1}>{itemSummary}{extra}</Text>

        <View style={styles.cardFooter}>
          <Text style={styles.totalLabel}>
            {item.items.length} item{item.items.length !== 1 ? "s" : ""}
          </Text>
          <Text style={styles.totalAmount}>R{Number(item.total).toFixed(2)}</Text>
        </View>

        {(item.status === "DELIVERED") && (
          <TouchableOpacity style={styles.reorderBtn}>
            <Ionicons name="refresh-outline" size={14} color="#0B6B4B" />
            <Text style={styles.reorderText}>Reorder</Text>
          </TouchableOpacity>
        )}
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>My Orders</Text>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabScroll} contentContainerStyle={styles.tabs}>
        {STATUS_TABS.map((tab, idx) => (
          <TouchableOpacity
            key={tab.key}
            style={[styles.tab, activeTab === idx && styles.tabActive]}
            onPress={() => setActiveTab(idx)}
          >
            <Text style={[styles.tabText, activeTab === idx && styles.tabTextActive]}>{tab.label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {loading && !refreshing ? (
        <View style={styles.loader}><ActivityIndicator size="large" color="#0B6B4B" /></View>
      ) : (
        <FlatList
          data={orders}
          keyExtractor={(item) => item.id}
          renderItem={renderOrder}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => fetchOrders(true)} tintColor="#0B6B4B" />
          }
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="bag-handle-outline" size={56} color="#A9A9A4" />
              <Text style={styles.emptyTitle}>No orders yet</Text>
              <Text style={styles.emptySub}>Your orders from local stores will appear here</Text>
              <TouchableOpacity style={styles.shopBtn} onPress={() => router.push("/(tabs)/stores" as never)}>
                <Text style={styles.shopBtnText}>Browse Stores</Text>
              </TouchableOpacity>
            </View>
          }
          contentContainerStyle={{ flexGrow: 1, paddingBottom: 20 }}
          showsVerticalScrollIndicator={false}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#FFFFFF" },
  header: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: "#ECEBE6" },
  title: { fontSize: 28, fontWeight: "800", letterSpacing: -0.5, color: "#141414" },
  tabScroll: { maxHeight: 48 },
  tabs: { paddingHorizontal: 16, paddingVertical: 8, gap: 8 },
  tab: {
    paddingHorizontal: 18, paddingVertical: 7, borderRadius: 20,
    backgroundColor: "#F4F4F1", borderWidth: 1, borderColor: "#E4E3DE",
  },
  tabActive: { backgroundColor: "#141414", borderColor: "#141414" },
  tabText: { fontSize: 13, color: "#6E6F6C", fontWeight: "500" },
  tabTextActive: { color: "#FFFFFF", fontWeight: "700" },
  loader: { flex: 1, alignItems: "center", justifyContent: "center" },
  card: {
    marginHorizontal: 16, marginTop: 12, backgroundColor: "#F4F4F1",
    borderRadius: 16, borderWidth: 1, borderColor: "#E4E3DE", padding: 14, gap: 8,
  },
  cardTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  storeLogoBox: {
    width: 40, height: 40, borderRadius: 12, backgroundColor: "#0B6B4B20",
    borderWidth: 1, borderColor: "#0B6B4B40", alignItems: "center", justifyContent: "center",
  },
  storeLogoText: { fontSize: 16, fontWeight: "800", color: "#0B6B4B" },
  cardMain: { flex: 1 },
  storeName: { fontSize: 14, fontWeight: "700", color: "#141414" },
  orderDate: { fontSize: 12, color: "#8A8B87", marginTop: 2 },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  statusText: { fontSize: 11, fontWeight: "700" },
  itemSummary: { fontSize: 12, color: "#6E6F6C" },
  cardFooter: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 2 },
  totalLabel: { fontSize: 12, color: "#8A8B87" },
  totalAmount: { fontSize: 15, fontWeight: "800", color: "#0B6B4B" },
  reorderBtn: {
    flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start",
    borderWidth: 1, borderColor: "#0B6B4B40", borderRadius: 8,
    paddingHorizontal: 12, paddingVertical: 6, marginTop: 2,
  },
  reorderText: { fontSize: 12, fontWeight: "700", color: "#0B6B4B" },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10, paddingHorizontal: 40, paddingTop: 80 },
  emptyTitle: { fontSize: 17, fontWeight: "700", color: "#8A8B87" },
  emptySub: { fontSize: 13, color: "#A9A9A4", textAlign: "center", lineHeight: 20 },
  shopBtn: { marginTop: 8, backgroundColor: "#141414", paddingHorizontal: 24, paddingVertical: 12, borderRadius: 10 },
  shopBtnText: { fontSize: 14, fontWeight: "700", color: "#FFFFFF" },
});
