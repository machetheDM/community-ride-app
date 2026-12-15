import React, { useState, useEffect, useCallback, useRef } from "react";
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity,
  TextInput, RefreshControl, ActivityIndicator,
  ScrollView,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useAuth } from "@/context/AuthContext";
import { API_URL } from "@/constants/api";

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

  const renderStore = ({ item }: { item: Store }) => (
    <TouchableOpacity
      style={styles.card}
      activeOpacity={0.8}
      onPress={() => router.push({ pathname: "/store/[id]", params: { id: item.id } })}
    >
      <View style={styles.cardHeader}>
        <View style={styles.logo}>
          <Text style={styles.logoText}>{item.name.charAt(0).toUpperCase()}</Text>
        </View>
        <View style={styles.cardInfo}>
          <View style={styles.cardTitleRow}>
            <Text style={styles.storeName} numberOfLines={1}>{item.name}</Text>
            <View style={[styles.badge, item.isOpen ? styles.badgeOpen : styles.badgeClosed]}>
              <Text style={[styles.badgeText, item.isOpen ? styles.badgeOpenText : styles.badgeClosedText]}>
                {item.isOpen ? "Open" : "Closed"}
              </Text>
            </View>
          </View>
          <Text style={styles.storeAddress} numberOfLines={1}>
            <Ionicons name="location-outline" size={11} color="#6E6F6C" /> {item.address}
          </Text>
          <View style={styles.cardMeta}>
            <View style={styles.metaItem}>
              <Ionicons name="star" size={12} color="#0B6B4B" />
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
    </TouchableOpacity>
  );

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Local Stores</Text>
        <View style={styles.searchBar}>
          <Ionicons name="search" size={16} color="#6E6F6C" />
          <TextInput
            style={styles.searchInput}
            placeholder="Search stores or products..."
            placeholderTextColor="#8A8B87"
            value={search}
            onChangeText={setSearch}
            returnKeyType="search"
          />
          {search.length > 0 && (
            <TouchableOpacity onPress={() => setSearch("")}>
              <Ionicons name="close-circle" size={16} color="#8A8B87" />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.catScroll} contentContainerStyle={styles.categories}>
        {CATEGORIES.map((cat) => (
          <TouchableOpacity
            key={cat}
            style={[styles.catChip, activeCategory === cat && styles.catChipActive]}
            onPress={() => setActiveCategory(cat)}
          >
            <Text style={[styles.catText, activeCategory === cat && styles.catTextActive]}>{cat}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {loading && !refreshing ? (
        <View style={styles.loader}>
          <ActivityIndicator size="large" color="#0B6B4B" />
        </View>
      ) : (
        <FlatList
          data={stores}
          keyExtractor={(item) => item.id}
          renderItem={renderStore}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => fetchStores(search, activeCategory, true)}
              tintColor="#0B6B4B"
            />
          }
          ListEmptyComponent={
            <View style={styles.empty}>
              <Ionicons name="storefront-outline" size={56} color="#A9A9A4" />
              <Text style={styles.emptyTitle}>
                {search ? "No stores found" : "No stores yet"}
              </Text>
              <Text style={styles.emptySub}>
                {search ? `No results for "${search}"` : "Approved stores in your area will appear here"}
              </Text>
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
  header: { paddingHorizontal: 20, paddingTop: 16, paddingBottom: 12, gap: 12 },
  title: { fontSize: 28, fontWeight: "800", letterSpacing: -0.5, color: "#141414" },
  searchBar: {
    flexDirection: "row", alignItems: "center", backgroundColor: "#F4F4F1",
    borderRadius: 999, paddingHorizontal: 16, paddingVertical: 12, gap: 8,
  },
  searchInput: { flex: 1, color: "#141414", fontSize: 14 },
  catScroll: { maxHeight: 48 },
  categories: { paddingHorizontal: 16, paddingVertical: 8, gap: 8 },
  catChip: {
    paddingHorizontal: 16, paddingVertical: 7, borderRadius: 20,
    backgroundColor: "#F4F4F1", borderWidth: 1, borderColor: "#E4E3DE",
  },
  catChipActive: { backgroundColor: "#141414", borderColor: "#141414" },
  catText: { fontSize: 13, color: "#6E6F6C", fontWeight: "500" },
  catTextActive: { color: "#FFFFFF", fontWeight: "700" },
  loader: { flex: 1, alignItems: "center", justifyContent: "center" },
  card: {
    marginHorizontal: 16, marginTop: 12, backgroundColor: "#FFFFFF",
    borderRadius: 16, borderWidth: 1, borderColor: "#E4E3DE", padding: 14, gap: 10,
  },
  cardHeader: { flexDirection: "row", gap: 12 },
  logo: {
    width: 56, height: 56, borderRadius: 12, backgroundColor: "#ECEBE6",
    alignItems: "center", justifyContent: "center",
  },
  logoText: { fontSize: 24, fontWeight: "800", color: "#141414" },
  cardInfo: { flex: 1, gap: 4 },
  cardTitleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  storeName: { flex: 1, fontSize: 15, fontWeight: "700", color: "#141414" },
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  badgeOpen: { backgroundColor: "#0B6B4B20" },
  badgeClosed: { backgroundColor: "#B4231820" },
  badgeText: { fontSize: 11, fontWeight: "700" },
  badgeOpenText: { color: "#0B6B4B" },
  badgeClosedText: { color: "#B42318" },
  storeAddress: { fontSize: 12, color: "#6E6F6C" },
  cardMeta: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 },
  metaItem: { flexDirection: "row", alignItems: "center", gap: 3 },
  metaText: { fontSize: 12, color: "#6E6F6C" },
  metaDot: { color: "#8A8B87", fontSize: 12 },
  catRow: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
  catTag: { backgroundColor: "#F4F4F1", borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  catTagText: { fontSize: 11, color: "#6E6F6C" },
  productCount: { marginLeft: "auto" as never, fontSize: 11, color: "#8A8B87" },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: 10, paddingHorizontal: 40, paddingTop: 80 },
  emptyTitle: { fontSize: 17, fontWeight: "700", color: "#8A8B87" },
  emptySub: { fontSize: 13, color: "#A9A9A4", textAlign: "center", lineHeight: 20 },
});
