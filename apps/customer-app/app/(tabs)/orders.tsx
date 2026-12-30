import React, { useState, useCallback, useRef } from "react";
import { View, Text, StyleSheet, SectionList, Pressable, RefreshControl, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { PageGround } from "@/components/brand/PageGround";
import { useAuth } from "@/context/AuthContext";
import { API_URL } from "@/constants/api";
import { authFetch } from "@/lib/session";
import { color, radius, size, space, type, rands, shadow } from "@/constants/theme";
import { useTabBarSpace } from "@/components/TabBar";
import { headline } from "@/constants/fonts";
import { EmptyPicture } from "@/components/Picture";
import { Badge, EmptyState, PageTitle, Rise, SkeletonList } from "@/components/ui";

const STATUS_TABS = [
  { key: "ALL", label: "All" },
  { key: "PENDING,CONFIRMED,PREPARING,READY_FOR_PICKUP,OUT_FOR_DELIVERY", label: "Active" },
  { key: "DELIVERED", label: "Delivered" },
  { key: "CANCELLED", label: "Cancelled" },
];

const ACTIVE_STATUSES = STATUS_TABS[1].key.split(",");
const isActive = (status: string) => ACTIVE_STATUSES.includes(status);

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
  const bottom = useTabBarSpace();
  const { token } = useAuth();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [activeTab, setActiveTab] = useState(0);
  /** The newest question asked: an older answer that arrives late is dropped. */
  const asked = useRef(0);
  /** The tab whose orders are on the screen, once there are any answers. */
  const shownTab = useRef<number | null>(null);

  const fetchOrders = useCallback(async (how: "first" | "pull" | "quiet") => {
    if (!token) return; // Still being read from the phone; the next run has it.
    const mine = ++asked.current;
    if (how === "pull") setRefreshing(true);
    if (how === "first") setLoading(true);
    try {
      const tabKey = STATUS_TABS[activeTab].key;
      const params = tabKey !== "ALL" ? `?status=${tabKey.split(",")[0]}` : "";
      const res = await authFetch(`${API_URL}/api/orders${params}`, {
      });
      const json = await res.json();
      if (mine !== asked.current) return;
      if (!json.success) throw new Error("orders");
      const allOrders: Order[] = json.data.items;
      const validStatuses = tabKey.split(",");
      setOrders(tabKey === "ALL" ? allOrders : allOrders.filter((o) => validStatuses.includes(o.status)));
      shownTab.current = activeTab;
      setFailed(false);
    } catch {
      if (mine !== asked.current) return;
      // What is on the screen stays when it was only being brought up to date.
      if (shownTab.current !== activeTab) { setOrders([]); setFailed(true); }
    } finally {
      if (mine === asked.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [token, activeTab]);

  // Every time the tab is opened, not only the first: an order placed since then must be here.
  useFocusEffect(useCallback(() => {
    void fetchOrders(shownTab.current === activeTab ? "quiet" : "first");
  }, [fetchOrders, activeTab]));

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleDateString("en-ZA", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

  const renderOrder = ({ item, index }: { item: Order; index: number }) => {
    const found = STATUS_META[item.status] ?? { label: item.status, tone: "neutral" as const };
    // Past orders (delivered, cancelled) are muted: a flat card, muted text and a
    // neutral chip, so the eye goes to what is still on its way (owner, 21 Dec 2026).
    const past = !isActive(item.status);
    const meta = past ? { ...found, tone: "neutral" as const } : found;
    const itemSummary = item.items.slice(0, 2).map((i) => `${i.quantity}× ${i.product.name}`).join(", ");
    const extra = item.items.length > 2 ? ` +${item.items.length - 2} more` : "";

    return (
      <Rise index={Math.min(index, 6)}>
      <Pressable
        style={({ pressed }) => [styles.card, past && styles.cardPast, pressed && (past ? styles.pressedPast : styles.pressed)]}
        // Cast like the other pushes in this app: expo-router's generated route
        // types are a local, uncommitted file and go stale when a screen is added.
        onPress={() => router.push(`/order/${item.id}` as never)}
        accessibilityRole="button"
        accessibilityLabel={`${past ? "Past order, " : ""}${item.store.name}, ${meta.label}, ${rands(item.total)}`}
      >
        <View style={styles.cardTop}>
          <View style={[styles.storeLogoBox, past && styles.storeLogoBoxPast]}>
            <Text style={[styles.storeLogoText, past && styles.mutedText]}>{item.store.name.charAt(0).toUpperCase()}</Text>
          </View>
          <View style={styles.cardMain}>
            <Text style={[type.bodyStrong, past && styles.mutedText]} numberOfLines={1}>{item.store.name}</Text>
            <Text style={type.caption}>{formatDate(item.createdAt)}</Text>
          </View>
          <Text style={[type.amount, past && styles.mutedText]}>{rands(item.total)}</Text>
        </View>
        <Text style={[type.caption, { color: past ? color.muted : color.ink2 }]} numberOfLines={1}>{itemSummary}{extra}</Text>
        <View style={styles.cardFooter}>
          <Badge label={meta.label} tone={meta.tone} dot />
          <Ionicons name="chevron-forward" size={18} color={color.subtle} />
        </View>
      </Pressable>
      </Rise>
    );
  };

  const active = orders.filter((o) => isActive(o.status));
  const pastOrders = orders.filter((o) => !isActive(o.status));
  const sections = [
    ...(active.length ? [{ title: "Active", data: active }] : []),
    ...(pastOrders.length ? [{ title: "Past orders", data: pastOrders }] : []),
  ];

  const filtered = STATUS_TABS[activeTab].key !== "ALL";

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <PageGround scene="shops" />
      <PageTitle title="Orders" titleStyle={headline} />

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
        <SectionList
          sections={sections}
          stickySectionHeadersEnabled={false}
          renderSectionHeader={({ section }) => (
            <Text style={[type.overline, styles.sectionHeader]} accessibilityRole="header">{section.title}</Text>
          )}
          keyExtractor={(item) => item.id}
          renderItem={renderOrder}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => fetchOrders("pull")} tintColor={color.ink} />
          }
          ListEmptyComponent={failed ? (
            <EmptyState
              icon="cloud-offline-outline"
              title="Could not load your orders"
              body="Check your signal and try again. Orders you placed are safe."
              action={{ title: "Try again", onPress: () => void fetchOrders("first") }}
            />
          ) : (
            <EmptyState
              icon="bag-handle-outline"
              art={filtered ? undefined : <EmptyPicture name="parcel" />}
              title={filtered ? `No ${STATUS_TABS[activeTab].label.toLowerCase()} orders` : "No orders yet"}
              body={filtered ? "Orders in this state show here." : "Order from a store near you and follow it here, from the kitchen to your door."}
              action={filtered ? undefined : { title: "Browse stores", onPress: () => router.push("/(tabs)/stores" as never) }}
            />
          )}
          contentContainerStyle={{ flexGrow: 1, paddingTop: space.sm, paddingBottom: bottom }}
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
  // Past card: flat (no shadow) with a hairline; the page grey shows through. Text is `muted` on surface, 5.49:1; logo letter on sunken 5.07:1; neutral chip ink2 on sunken 9.4:1 (all AA, measured).
  cardPast: { backgroundColor: color.surface, shadowOpacity: 0, elevation: 0, borderWidth: 1, borderColor: color.lineStrong },
  storeLogoBoxPast: { backgroundColor: color.sunken },
  mutedText: { color: color.muted },
  sectionHeader: { marginHorizontal: space.xl, marginTop: space.lg },
  pressed: { backgroundColor: color.surface },
  pressedPast: { backgroundColor: color.sunken },
  cardTop: { flexDirection: "row", alignItems: "center", gap: space.md },
  storeLogoBox: {
    width: size.avatar, height: size.avatar, borderRadius: radius.md, backgroundColor: color.brandSoft,
    alignItems: "center", justifyContent: "center",
  },
  storeLogoText: { fontSize: 16, fontWeight: "800", color: color.brand },
  cardMain: { flex: 1 },
  cardFooter: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
});
