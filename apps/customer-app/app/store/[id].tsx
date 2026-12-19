import React, { useState, useEffect } from "react";
import { View, Text, StyleSheet, SectionList, Pressable, RefreshControl } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { AddressAutocomplete } from "@ride/maps-service/native";
import { API_URL } from "@/constants/api";
import { authFetch } from "@/lib/session";
import { useAuth } from "@/context/AuthContext";
import { useMapsClient } from "@/hooks/useMapsClient";
import { DeliveryFeeLine, useDeliveryQuote } from "@/components/DeliveryFeeQuote";
import { color, radius, size, space, type, rands, shadow } from "@/constants/theme";
import {
  Badge, Banner, BottomBar, Button, Divider, EmptyState, Field, KeyValue, Sheet, Skeleton, Alert,
} from "@/components/ui";
import { PhotoGallery, ProductThumb, type ProductPhotoRef } from "@/components/ProductPhotos";

interface Product {
  id: string;
  name: string;
  description: string | null;
  price: string;
  imageUrl: string | null;
  isAvailable: boolean;
  /** Approved photos only, first one first (backlog R3). */
  photos?: ProductPhotoRef[];
}

interface Category {
  id: string;
  name: string;
  products: Product[];
}

interface StoreDetail {
  id: string;
  name: string;
  description: string | null;
  address: string;
  isOpen: boolean;
  rating: number;
  deliveryFee: string;
  minimumOrder: string;
  openTime: string | null;
  closeTime: string | null;
  categories: Category[];
  /** The shopping complex the store is in, when it is in one: it sets the fee and the delivery zone. */
  complex: { name: string; deliveryRadiusKm: number } | null;
  _count: { products: number; orders: number };
}

interface CartItem {
  product: Product;
  qty: number;
}

export default function StoreDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { token } = useAuth();
  const [store, setStore] = useState<StoreDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [cart, setCart] = useState<Record<string, CartItem>>({});
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const mapsClient = useMapsClient();
  const [deliveryAddress, setDeliveryAddress] = useState("");
  // Set when the customer picks a suggestion; cleared when they type again, so a
  // point is never sent for an address it does not belong to.
  const [deliveryPoint, setDeliveryPoint] = useState<{ lat: number; lng: number } | null>(null);
  const [placing, setPlacing] = useState(false);
  const [orderSuccess, setOrderSuccess] = useState(false);
  const [galleryFor, setGalleryFor] = useState<Product | null>(null);

  const fetchStore = async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    try {
      const res = await fetch(`${API_URL}/api/stores/${id}`);
      const json = await res.json();
      if (json.success) setStore(json.data);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => { fetchStore(); }, [id]);

  const addToCart = (product: Product) => {
    setCart((prev) => ({
      ...prev,
      [product.id]: { product, qty: (prev[product.id]?.qty ?? 0) + 1 },
    }));
  };

  const removeFromCart = (productId: string) => {
    setCart((prev) => {
      const current = prev[productId];
      if (!current || current.qty <= 1) {
        const next = { ...prev };
        delete next[productId];
        return next;
      }
      return { ...prev, [productId]: { ...current, qty: current.qty - 1 } };
    });
  };

  const cartTotal = Object.values(cart).reduce(
    (sum, item) => sum + Number(item.product.price) * item.qty, 0
  );
  const cartCount = Object.values(cart).reduce((sum, item) => sum + item.qty, 0);
  // The fee grows with the items (backlog R4); the server quotes it, never this screen.
  const deliveryQuote = useDeliveryQuote(store?.id, cartCount);
  const orderTotal = deliveryQuote ? cartTotal + Number(deliveryQuote.fee) : null;

  const placeOrder = async () => {
    if (!token) { Alert.alert("Please sign in first"); return; }
    if (!deliveryAddress.trim()) { Alert.alert("Enter your delivery address"); return; }
    if (!store) return;
    setPlacing(true);
    try {
      const res = await authFetch(`${API_URL}/api/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          storeId: store.id,
          items: Object.values(cart).map((c) => ({ productId: c.product.id, quantity: c.qty })),
          deliveryAddress: deliveryAddress.trim(),
          // The picked suggestion's point, or none: this used to send 0,0, a spot in
          // the Gulf of Guinea. Without a point the server geocodes the address.
          ...(deliveryPoint ? { deliveryLat: deliveryPoint.lat, deliveryLng: deliveryPoint.lng } : {}),
          paymentMethod: "CASH",
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? "Failed");
      setOrderSuccess(true);
      setCart({});
      setTimeout(() => {
        setCheckoutOpen(false);
        setOrderSuccess(false);
        setDeliveryAddress("");
        setDeliveryPoint(null);
        router.push("/(tabs)/orders" as never);
      }, 1800);
    } catch (e: unknown) {
      Alert.alert("Order failed", e instanceof Error ? e.message : "Please try again");
    } finally {
      setPlacing(false);
    }
  };

  const sections = store?.categories
    .filter((c) => c.products.length > 0)
    .map((c) => ({ title: c.name, data: c.products })) ?? [];

  const minimum = store ? Number(store.minimumOrder) : 0;
  const shortOfMinimum = Math.max(0, minimum - cartTotal);
  const closed = store ? !store.isOpen : false;

  if (loading) {
    return (
      <SafeAreaView style={styles.container} edges={["bottom"]}>
        <View style={styles.storeHeader} accessibilityLabel="Loading the store" accessibilityRole="progressbar">
          <Skeleton width={72} height={72} rounded={radius.lg} />
          <Skeleton width="60%" height={24} />
          <Skeleton width="85%" height={14} />
          <Skeleton width="45%" height={14} />
        </View>
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={styles.productRow}>
            <Skeleton width={76} height={76} rounded={radius.md} />
            <View style={{ flex: 1, gap: space.sm }}>
              <Skeleton width="55%" height={15} />
              <Skeleton width="80%" height={12} />
              <Skeleton width="25%" height={14} />
            </View>
            <Skeleton width={44} height={44} rounded={22} />
          </View>
        ))}
      </SafeAreaView>
    );
  }

  if (!store) {
    return (
      <SafeAreaView style={styles.container} edges={["bottom"]}>
        <EmptyState
          icon="storefront-outline"
          title="This store is not available"
          body="It may have closed for good, or the link is out of date."
          action={{ title: "See other stores", onPress: () => router.replace("/(tabs)/stores" as never) }}
        />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={["bottom"]}>
      <Stack.Screen options={{ headerTitle: store.name }} />
      <SectionList
        sections={sections}
        keyExtractor={(item) => item.id}
        stickySectionHeadersEnabled
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => fetchStore(true)} tintColor={color.ink} />
        }
        ListHeaderComponent={
          <View style={styles.storeHeader}>
            <View style={styles.heroLogo}>
              <Text style={styles.heroLogoText}>{store.name.charAt(0).toUpperCase()}</Text>
            </View>
            <Text style={type.title} accessibilityRole="header">{store.name}</Text>
            {store.description ? <Text style={[type.body, { color: color.muted }]}>{store.description}</Text> : null}
            <View style={styles.metaRow}>
              <Badge
                label={`${store.isOpen ? "Open" : "Closed"}${store.openTime && store.closeTime ? ` · ${store.openTime}–${store.closeTime}` : ""}`}
                tone={store.isOpen ? "brand" : "danger"}
                dot
              />
              <View style={styles.metaItem}>
                <Ionicons name="star" size={13} color={color.ink} />
                <Text style={styles.metaText}>{store.rating.toFixed(1)}</Text>
              </View>
              <Text style={styles.metaText}>· {store._count.orders} {store._count.orders === 1 ? "order" : "orders"}</Text>
            </View>
            <View style={styles.facts}>
              <View style={styles.fact}>
                <Ionicons name="bicycle-outline" size={18} color={color.ink} />
                <Text style={styles.factValue}>R{Number(store.deliveryFee).toFixed(0)}</Text>
                <Text style={styles.factLabel}>delivery, 1 item</Text>
              </View>
              <View style={styles.factDivider} />
              <View style={styles.fact}>
                <Ionicons name="bag-outline" size={18} color={color.ink} />
                <Text style={styles.factValue}>R{minimum.toFixed(0)}</Text>
                <Text style={styles.factLabel}>minimum</Text>
              </View>
              <View style={styles.factDivider} />
              <View style={[styles.fact, { flex: 1.6 }]}>
                <Ionicons name="location-outline" size={18} color={color.ink} />
                <Text style={styles.factLabel} numberOfLines={2}>{store.address}</Text>
              </View>
            </View>
            {closed ? (
              <Banner
                tone="warn"
                title="Closed right now"
                body={store.openTime ? `You can look at the menu. Orders open again at ${store.openTime}.` : "You can look at the menu, but it takes no orders now."}
              />
            ) : null}
          </View>
        }
        renderSectionHeader={({ section }) => (
          <View style={styles.sectionHeader}>
            <Text style={type.heading} accessibilityRole="header">{section.title}</Text>
          </View>
        )}
        renderItem={({ item }) => {
          const qty = cart[item.id]?.qty ?? 0;
          const unavailable = closed || !item.isAvailable;
          return (
            <View style={[styles.productRow, !item.isAvailable && { opacity: 0.5 }]}>
              <ProductThumb name={item.name} photos={item.photos} onOpen={() => setGalleryFor(item)} />
              <View style={styles.productInfo}>
                <Text style={type.bodyStrong}>{item.name}</Text>
                {item.description ? <Text style={type.caption} numberOfLines={2}>{item.description}</Text> : null}
                <Text style={styles.productPrice}>{rands(item.price)}</Text>
                {!item.isAvailable ? <Text style={type.caption}>Sold out</Text> : null}
              </View>
              {qty > 0 ? (
                <View style={styles.stepper}>
                  <Pressable style={styles.stepBtn} onPress={() => removeFromCart(item.id)} accessibilityRole="button" accessibilityLabel={`Remove one ${item.name}`}>
                    <Ionicons name={qty === 1 ? "trash-outline" : "remove"} size={18} color={color.onInk} />
                  </Pressable>
                  <Text style={styles.stepQty} accessibilityLabel={`${qty} in your basket`}>{qty}</Text>
                  <Pressable style={styles.stepBtn} onPress={() => addToCart(item)} disabled={unavailable} accessibilityRole="button" accessibilityLabel={`Add ${item.name}`}>
                    <Ionicons name="add" size={18} color={color.onInk} />
                  </Pressable>
                </View>
              ) : (
                <Pressable
                  style={({ pressed }) => [styles.addBtn, pressed && { backgroundColor: color.sunken }, unavailable && { opacity: 0.4 }]}
                  onPress={() => addToCart(item)}
                  disabled={unavailable}
                  accessibilityRole="button"
                  accessibilityLabel={`Add ${item.name}`}
                  accessibilityState={{ disabled: unavailable }}
                >
                  <Ionicons name="add" size={22} color={color.ink} />
                </Pressable>
              )}
            </View>
          );
        }}
        ListEmptyComponent={
          <EmptyState icon="fast-food-outline" title="No products yet" body="This store has not added its menu yet." compact />
        }
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: cartCount > 0 ? 140 : space.xxl }}
      />

      {cartCount > 0 && (
        <BottomBar note={shortOfMinimum > 0 ? `Add ${rands(shortOfMinimum)} more to reach this store's R${minimum.toFixed(0)} minimum.` : undefined}>
          <Button
            testID="view-basket"
            title={`View basket · ${cartCount} item${cartCount === 1 ? "" : "s"}`}
            trailing={orderTotal === null ? undefined : rands(orderTotal)}
            onPress={() => setCheckoutOpen(true)}
            disabled={shortOfMinimum > 0}
          />
        </BottomBar>
      )}

      <PhotoGallery
        visible={galleryFor !== null}
        title={galleryFor?.name ?? ""}
        photos={galleryFor?.photos ?? []}
        onClose={() => setGalleryFor(null)}
      />

      <Sheet
        visible={checkoutOpen}
        title={orderSuccess ? "Order placed" : "Checkout"}
        onClose={() => setCheckoutOpen(false)}
        locked={placing || orderSuccess}
        footer={orderSuccess ? undefined : (
          <Button
            testID="place-order"
            title="Place order"
            trailing={orderTotal === null ? undefined : rands(orderTotal)}
            onPress={placeOrder}
            loading={placing}
            disabled={!deliveryAddress.trim() || orderTotal === null}
            accessibilityHint={deliveryAddress.trim() ? undefined : "Enter your delivery address first"}
          />
        )}
      >
        {orderSuccess ? (
          <View style={styles.successBox} accessibilityLiveRegion="assertive">
            <View style={styles.successIcon}>
              <Ionicons name="checkmark" size={36} color={color.onInk} />
            </View>
            <Text style={type.title}>{store.name} has your order</Text>
            <Text style={[type.body, { color: color.muted, textAlign: "center" }]}>
              We will tell you when they accept it. Taking you to your orders…
            </Text>
          </View>
        ) : (
          <>
            <Text style={styles.sheetLabel}>{store.name}</Text>
            {Object.values(cart).map(({ product, qty }) => (
              <View key={product.id} style={styles.cartLine}>
                <View style={styles.cartQty}><Text style={styles.cartQtyText}>{qty}</Text></View>
                <Text style={[type.body, { flex: 1, color: color.ink }]} numberOfLines={1}>{product.name}</Text>
                <Text style={styles.cartLinePrice}>{rands(Number(product.price) * qty)}</Text>
              </View>
            ))}
            <Divider />
            <View style={{ paddingVertical: space.sm }}>
              <KeyValue label="Subtotal" value={rands(cartTotal)} />
              <DeliveryFeeLine quote={deliveryQuote} />
              {orderTotal !== null && <KeyValue label="Total" value={rands(orderTotal)} strong />}
            </View>

            <Field
              label="Deliver to"
              hint={store.complex ? `${store.complex.name} delivers within ${store.complex.deliveryRadiusKm} km.` : "Choose your address from the list as you type."}
              style={{ marginTop: space.lg, zIndex: 30 }}
            >
              <View style={styles.addressBox}>
                <Ionicons name="location-outline" size={18} color={color.muted} />
                <AddressAutocomplete
                  testID="delivery-address-input"
                  client={mapsClient}
                  placeholder="Start typing your address"
                  value={deliveryAddress}
                  onChangeText={(text) => { setDeliveryAddress(text); setDeliveryPoint(null); }}
                  onSelect={(addr) => {
                    setDeliveryAddress(addr.formatted);
                    setDeliveryPoint({ lat: addr.lat, lng: addr.lng });
                  }}
                />
              </View>
            </Field>

            {/* Card needs a licensed provider that splits the payout; none is chosen yet. */}
            <View style={styles.cashRow}>
              <Ionicons name="cash-outline" size={20} color={color.brand} />
              <View style={{ flex: 1 }}>
                <Text style={type.bodyStrong}>Cash on delivery</Text>
                <Text style={type.caption}>You pay the rider when your order arrives.</Text>
              </View>
            </View>
          </>
        )}
      </Sheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: color.surface },
  storeHeader: { padding: space.xl, gap: space.md },
  heroLogo: {
    width: 72, height: 72, borderRadius: radius.lg, backgroundColor: color.brandSoft,
    alignItems: "center", justifyContent: "center",
  },
  heroLogoText: { fontSize: 32, fontWeight: "800", color: color.brand },
  metaRow: { flexDirection: "row", alignItems: "center", gap: space.sm, flexWrap: "wrap" },
  metaItem: { flexDirection: "row", alignItems: "center", gap: 4 },
  metaText: { ...type.label, color: color.ink2 },
  facts: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: space.md,
    paddingHorizontal: space.sm,
    borderRadius: radius.xl,
    backgroundColor: color.canvas,
    ...shadow.card,
  },
  fact: { flex: 1, alignItems: "center", gap: 2, paddingHorizontal: space.xs },
  factValue: { ...type.amount, fontSize: 15 },
  factLabel: { ...type.caption, textAlign: "center" },
  factDivider: { width: 1, alignSelf: "stretch", backgroundColor: color.line },
  sectionHeader: {
    backgroundColor: color.canvas, paddingHorizontal: space.xl, paddingTop: space.lg, paddingBottom: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.line,
  },
  productRow: {
    flexDirection: "row", alignItems: "center", paddingHorizontal: space.xl, paddingVertical: space.lg,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.line, gap: space.md,
  },
  productInfo: { flex: 1, gap: space.xs },
  productPrice: { ...type.amount, fontSize: 15, marginTop: 2 },
  addBtn: {
    width: size.touch, height: size.touch, borderRadius: size.touch / 2,
    borderWidth: 1.5, borderColor: color.lineStrong, backgroundColor: color.canvas,
    alignItems: "center", justifyContent: "center",
  },
  stepper: {
    flexDirection: "row", alignItems: "center", backgroundColor: color.ink, borderRadius: radius.pill, height: size.touch,
  },
  stepBtn: { width: size.touch, height: size.touch, alignItems: "center", justifyContent: "center" },
  stepQty: { minWidth: 18, textAlign: "center", fontSize: 15, fontWeight: "800", color: color.onInk },
  sheetLabel: { ...type.overline, marginTop: space.sm, marginBottom: space.sm },
  cartLine: { flexDirection: "row", alignItems: "center", gap: space.md, paddingVertical: space.sm },
  cartQty: {
    minWidth: 28, height: 28, borderRadius: radius.sm, backgroundColor: color.surface,
    alignItems: "center", justifyContent: "center", paddingHorizontal: space.xs,
  },
  cartQtyText: { fontSize: 13, fontWeight: "800", color: color.ink },
  cartLinePrice: { ...type.body, color: color.ink, fontVariant: ["tabular-nums"] },
  addressBox: {
    flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: size.field,
    backgroundColor: color.canvas, borderRadius: radius.md, paddingHorizontal: space.lg,
    borderWidth: 1.5, borderColor: color.line, zIndex: 30,
  },
  cashRow: {
    flexDirection: "row", alignItems: "center", gap: space.md, marginTop: space.lg,
    padding: space.lg, borderRadius: radius.lg, backgroundColor: color.brandSoft,
  },
  successBox: { alignItems: "center", paddingVertical: space.xxxl, gap: space.md },
  successIcon: {
    width: 72, height: 72, borderRadius: 36, backgroundColor: color.brand,
    alignItems: "center", justifyContent: "center",
  },
});
