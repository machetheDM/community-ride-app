import React, { useState, useEffect, useCallback, useRef } from "react";
import { View, Text, StyleSheet, FlatList, Pressable, TextInput, RefreshControl, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { PageGround } from "@/components/brand/PageGround";
import { StoreFront } from "@/components/StoreFront";
import { useTabBarSpace } from "@/components/TabBar";
import { headline } from "@/constants/fonts";
import { shortRands } from "@/lib/stores";
import { API_URL } from "@/constants/api";

import { color, radius, size, space, type, shadow } from "@/constants/theme";
import { EmptyPicture, RowPicture } from "@/components/Picture";
import { EmptyState, ListGroup, ListRow, PageTitle, Rise, Skeleton } from "@/components/ui";
import { PHARMACY_SERVICE, SHOPPER_SERVICE } from "@/constants/brand";
const CATEGORIES = ["All", "Food", "Grocery", "Pharmacy", "Fashion", "Hardware"];

interface Store {
  id: string;
  name: string;
  isOpen: boolean;
  deliveryFee: string;
  minimumOrder: string;
  categories: { id: string; name: string }[];
}

export default function StoresScreen() {
  const router = useRouter();
  const bottom = useTabBarSpace();
  // Home's tiles open this tab on one kind of store.
  const { category } = useLocalSearchParams<{ category?: string }>();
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
    if (category && CATEGORIES.includes(category)) setActiveCategory(category);
  }, [category]);

  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => fetchStores(search, activeCategory), 350);
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, [search, activeCategory, fetchStores]);

  const renderStore = ({ item, index }: { item: Store; index: number }) => (
    <Rise index={Math.min(index, 6)}>
      <StoreFront
        store={item}
        stripes={14}
        detail={`Min ${shortRands(item.minimumOrder)}`}
        style={styles.store}
        onPress={() => router.push({ pathname: "/store/[id]", params: { id: item.id } })}
      />
    </Rise>
  );

  // The errands (R9, R10, ADR 0017): a shopper across a complex, and the partner pharmacy. They
  // scroll with the stores, and step aside while someone is looking for a store.
  const errands = search ? undefined : (
    <View style={styles.errands}>
      <ListGroup>
        <ListRow leading={<RowPicture name="basket" />} title={SHOPPER_SERVICE} subtitle="One list, several shops, bought for you" onPress={() => router.push("/errand/shop")} />
        <ListRow leading={<RowPicture name="pharmacyBag" />} title={PHARMACY_SERVICE} subtitle="Sealed, with the pharmacist's answers" onPress={() => router.push("/errand/pharmacy")} />
        <ListRow leading={<RowPicture name="shoppingList" />} title="Your errands" last onPress={() => router.push("/errand" as never)} />
      </ListGroup>
    </View>
  );

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <PageGround scene="shops" />
      <PageTitle title="Stores" subtitle="Food, groceries and more, delivered by local riders." titleStyle={headline} />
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
        <View style={{ paddingTop: space.md }} accessibilityLabel="Loading the stores" accessibilityRole="progressbar">
          {[0, 1, 2].map((i) => <Skeleton key={i} height={124} rounded={radius.xl} style={styles.loading} />)}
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
              tintColor={color.ink}
            />
          }
          ListHeaderComponent={errands}
          ListEmptyComponent={
            <EmptyState
              icon={search ? "search-outline" : "storefront-outline"}
              art={search ? undefined : <EmptyPicture name="basket" />}
              title={search ? `Nothing found for "${search}"` : activeCategory !== "All" ? `No ${activeCategory.toLowerCase()} stores yet` : "No stores here yet"}
              body={search ? "Try a shorter word, or a store's name." : "Approved stores in your area show up here."}
              action={search || activeCategory !== "All" ? { title: "Show all stores", onPress: () => { setSearch(""); setActiveCategory("All"); } } : undefined}
            />
          }
          contentContainerStyle={{ flexGrow: 1, paddingBottom: bottom }}
          showsVerticalScrollIndicator={false}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: color.surface },
  header: { paddingHorizontal: space.xl, paddingBottom: space.sm },
  searchBar: {
    flexDirection: "row", alignItems: "center", backgroundColor: color.canvas,
    borderRadius: radius.pill, paddingLeft: space.lg, height: size.field, gap: space.sm, ...shadow.card,
  },
  searchInput: { flex: 1, color: color.ink, fontSize: 16, height: size.field },
  clear: { width: size.touch, height: size.touch, alignItems: "center", justifyContent: "center" },
  catScroll: { flexGrow: 0, flexShrink: 0 },
  categories: { paddingHorizontal: space.xl, paddingVertical: space.sm, gap: space.sm },
  catChip: {
    paddingHorizontal: space.lg, height: 44, justifyContent: "center", borderRadius: radius.pill,
    backgroundColor: color.canvas,
  },
  catChipActive: { backgroundColor: color.deep },
  catText: { fontSize: 14, color: color.ink2, fontWeight: "600" },
  catTextActive: { color: color.canvas, fontWeight: "700" },
  errands: { paddingTop: space.md },
  store: { marginHorizontal: space.xl, marginTop: space.lg },
  loading: { alignSelf: "stretch", marginHorizontal: space.xl, marginTop: space.lg, width: "auto" },
});
