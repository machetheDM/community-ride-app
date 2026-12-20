import React, { useState, useEffect, useCallback, useRef } from "react";
import { View, Text, StyleSheet, FlatList, Pressable, TextInput, RefreshControl, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useAuth } from "@/context/AuthContext";
import { API_URL } from "@/constants/api";

import { color, radius, size, space, type, shadow } from "@/constants/theme";
import { Badge, EmptyState, ListGroup, ListRow, PageTitle, Rise, SkeletonList } from "@/components/ui";
import { PHARMACY_SERVICE, SHOPPER_SERVICE } from "@/constants/brand";
const CATEGORIES = ["All", "Food", "Grocery", "Pharmacy", "Fashion", "Hardware"];

interface Store {
  id: string;
  name: string;
  description: string | null;
  address: string;
  logoUrl: string | null;
  isOpen: boolean;
  rating: number;
  deliveryFee: string;
  minimumOrder: string;
  openTime: string | null;
  closeTime: string | null;
  categories: { id: string; name: string }[];
  _count: { products: number; orders: number };
}

export default function StoresScreen() {
  const router = useRouter();
  const { token } = useAuth();
  const [stores, setStores] = useState<Store[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState("");
  const [activeCategory, setActiveCategory] = useState("All");
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const fetchStores = useCallback(async (q: string, cat: string, isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    try {
      const params = new URLSearchParams({ ...(q ? { search: q } : {}), ...(cat !== "All" ? { category: cat } : {}) });
      const res = await fetch(`${API_URL}/api/stores?${params}`);
      const json = await res.json();
      if (json.success) setStores(json.data);
    } catch {
      setStores([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => fetchStores(search, activeCategory), 350);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [search, activeCategory, fetchStores]);

  const renderStore = ({ item, index }: { item: Store; index: number }) => (
    <Rise index={Math.min(index, 6)}>
    <Pressable
      style={({ pressed }) => [styles.card, pressed && { backgroundColor: color.surface }]}
      onPress={() => router.push({ pathname: "/store/[id]", params: { id: item.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${item.name}, ${item.isOpen ? "open" : "closed"}, delivery R${Number(item.deliveryFee).toFixed(0)}`}
    >
      <View style={styles.cardHeader}>
        <View style={styles.logo}>
          <Text style={styles.logoText}>{item.name.charAt(0).toUpperCase()}</Text>
        </View>
        <View style={styles.cardInfo}>
          <View style={styles.cardTitleRow}>
            <Text style={styles.storeName} numberOfLines={1}>{item.name}</Text>
            <Badge label={item.isOpen ? "Open" : "Closed"} tone={item.isOpen ? "brand" : "danger"} dot />
          </View>
          <Text style={styles.storeAddress} numberOfLines={1}>
            <Ionicons name="location-outline" size={11} color={color.muted} /> {item.address}
          </Text>
          <View style={styles.cardMeta}>
            <View style={styles.metaItem}>
              <Ionicons name="star" size={12} color={color.ink} />
              <Text style={styles.metaText}>{item.rating.toFixed(1)}</Text>
            </View>
            <Text style={styles.metaDot}>·</Text>
            <Text style={styles.metaText}>R{Number(item.deliveryFee).toFixed(0)} delivery</Text>
            <Text style={styles.metaDot}>·</Text>
            <Text style={styles.metaText}>Min R{Number(item.minimumOrder).toFixed(0)}</Text>
          </View>
        </View>
      </View>
      {item.categories.length > 0 && (
        <View style={styles.catRow}>
          {item.categories.slice(0, 3).map((c) => (
            <View key={c.id} style={styles.catTag}>
              <Text style={styles.catTagText}>{c.name}</Text>
            </View>
          ))}
          <Text style={styles.productCount}>{item._count.products} items</Text>
        </View>
      )}
    </Pressable>
    </Rise>
  );

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <PageTitle title="Stores" subtitle="Food, groceries and more, delivered by local riders." />
      {/* The errands (R9, R10, ADR 0017): a shopper across a complex, and the partner pharmacy. */}
      <View style={styles.errands}>
        <ListGroup>
          <ListRow icon="basket-outline" title={SHOPPER_SERVICE} subtitle="One list, several shops, bought for you" onPress={() => router.push("/errand/shop")} />
          <ListRow icon="medkit-outline" title={PHARMACY_SERVICE} subtitle="Sealed, with the pharmacist's answers" onPress={() => router.push("/errand/pharmacy")} />
          <ListRow icon="receipt-outline" title="Your errands" last onPress={() => router.push("/errand")} />
        </ListGroup>
      </View>
      <View style={styles.header}>
        <View style={styles.searchBar}>
          <Ionicons name="search" size={16} color={color.muted} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search stores or products"
            accessibilityLabel="Search stores or products"
            placeholderTextColor={color.subtle}
            value={search}
            onChangeText={setSearch}
            returnKeyType="search"
          />
          {search.length > 0 && (
            <Pressable onPress={() => setSearch("")} style={styles.clear} accessibilityRole="button" accessibilityLabel="Clear the search">
              <Ionicons name="close-circle" size={20} color={color.muted} />
            </Pressable>
          )}
        </View>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.catScroll} contentContainerStyle={styles.categories}>
        {CATEGORIES.map((cat) => (
          <Pressable
            key={cat}
            style={[styles.catChip, activeCategory === cat && styles.catChipActive]}
            onPress={() => setActiveCategory(cat)}
            accessibilityRole="tab"
            accessibilityState={{ selected: activeCategory === cat }}
          >
            <Text style={[styles.catText, activeCategory === cat && styles.catTextActive]}>{cat}</Text>
          </Pressable>
        ))}
      </ScrollView>

      {loading && !refreshing ? (
        <SkeletonList rows={4} />
      ) : (
        <FlatList
          data={stores}
          keyExtractor={(item) => item.id}
          renderItem={renderStore}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => fetchStores(search, activeCategory, true)}
              tintColor={color.ink}
            />
          }
          ListEmptyComponent={
            <EmptyState
              icon={search ? "search-outline" : "storefront-outline"}
              title={search ? `Nothing found for "${search}"` : activeCategory !== "All" ? `No ${activeCategory.toLowerCase()} stores yet` : "No stores here yet"}
              body={search ? "Try a shorter word, or a store's name." : "Approved stores in your area show up here."}
              action={search || activeCategory !== "All" ? { title: "Show all stores", onPress: () => { setSearch(""); setActiveCategory("All"); } } : undefined}
            />
          }
          contentContainerStyle={{ flexGrow: 1, paddingBottom: 20 }}
          showsVerticalScrollIndicator={false}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  errands: { paddingHorizontal: space.lg, paddingBottom: space.md },
  container: { flex: 1, backgroundColor: color.surface },
  header: { paddingHorizontal: space.xl, paddingBottom: space.sm },
  searchBar: {
    flexDirection: "row", alignItems: "center", backgroundColor: color.canvas,
    borderRadius: radius.pill, paddingLeft: space.lg, height: size.field, gap: space.sm, ...shadow.card,
  },
  searchInput: { flex: 1, color: color.ink, fontSize: 16, height: size.field },
  clear: { width: size.touch, height: size.touch, alignItems: "center", justifyContent: "center" },
  catScroll: { flexGrow: 0 },
  categories: { paddingHorizontal: space.xl, paddingVertical: space.sm, gap: space.sm },
  catChip: {
    paddingHorizontal: space.lg, height: 44, justifyContent: "center", borderRadius: radius.pill,
    backgroundColor: color.canvas,
  },
  catChipActive: { backgroundColor: color.ink },
  catText: { fontSize: 14, color: color.ink2, fontWeight: "600" },
  catTextActive: { color: color.onInk, fontWeight: "700" },
  card: {
    marginHorizontal: space.xl, marginTop: space.md, backgroundColor: color.canvas,
    borderRadius: radius.xl, padding: space.lg, gap: space.md, ...shadow.card,
  },
  cardHeader: { flexDirection: "row", gap: space.md },
  logo: {
    width: 56, height: 56, borderRadius: radius.md, backgroundColor: color.sunken,
    alignItems: "center", justifyContent: "center",
  },
  logoText: { fontSize: 24, fontWeight: "800", color: color.ink },
  cardInfo: { flex: 1, gap: space.xs },
  cardTitleRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
  storeName: { ...type.bodyStrong, flex: 1 },
  storeAddress: { ...type.caption },
  cardMeta: { flexDirection: "row", alignItems: "center", gap: space.xs, marginTop: 2 },
  metaItem: { flexDirection: "row", alignItems: "center", gap: 3 },
  metaText: { ...type.caption, color: color.ink2 },
  metaDot: { ...type.caption },
  catRow: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
  catTag: { backgroundColor: color.surface, borderRadius: radius.sm, paddingHorizontal: space.sm, paddingVertical: 3 },
  catTagText: { ...type.caption },
  productCount: { marginLeft: "auto" as never, ...type.caption },
});
