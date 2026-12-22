import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Animated, View, Text, StyleSheet, Pressable, RefreshControl, ScrollView, useWindowDimensions, type FlatList, type ViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { AddressAutocomplete } from "@ride/maps-service/native";
import { API_URL } from "@/constants/api";
import { authFetch } from "@/lib/session";
import { useAuth } from "@/context/AuthContext";
import { useBasket } from "@/context/BasketContext";
import { useMapsClient } from "@/hooks/useMapsClient";
import { useLightStatusBar } from "@/hooks/useStatusBar";
import { DeliveryFeeLine, useDeliveryQuote } from "@/components/DeliveryFeeQuote";
import { CountBadge } from "@/components/brand/CountBadge";
import { ProductPicture, productPhotoUrl } from "@/components/ProductPhotos";
import { BACK, Fact, ShopFront, ShopRoof, useShopFront } from "@/components/ShopFront";
import { Stepper } from "@/components/Stepper";
import { color, radius, shadow, size, space, type, rands } from "@/constants/theme";
import {
  Alert, Banner, Button, Divider, EmptyState, Field, KeyValue, PressScale, Rise, Sheet, Skeleton, SlideUp, useFly, useStay,
} from "@/components/ui";
import { openProduct } from "@/lib/open-product";
import { hoursLine, shortRands, useStore, type Product } from "@/lib/stores";

const GAP = 14;
/** How far the kinds of food move aside for the back button once they stop beside it. */
const ASIDE = 66;

/**
 * A store as a shop front (the owner's choice, 22 December 2026): its awning stays at the top,
 * its name is the sign, and the shelf is a grid of the store's own approved photos. A card opens
 * into the product's page; + puts one straight in the basket. The kinds of food stop beside the back
 * button as the shelf scrolls, so they are always in reach and never under it.
 */
export default function StoreDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { token } = useAuth();
  const { store, loading, refreshing, refresh } = useStore(id);
  const basket = useBasket(id);
  const [category, setCategory] = useState("All");
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const mapsClient = useMapsClient();
  const [deliveryAddress, setDeliveryAddress] = useState("");
  // Set when the customer picks a suggestion; cleared when they type again, so a
  // point is never sent for an address it does not belong to.
  const [deliveryPoint, setDeliveryPoint] = useState<{ lat: number; lng: number } | null>(null);
  const [placing, setPlacing] = useState(false);
  const [orderSuccess, setOrderSuccess] = useState(false);
  const count = useRef<ViewInstance>(null);
  const { fly, layer } = useFly();
  useLightStatusBar();

  // Prices and sold-out products follow the server: the basket takes the menu that was just read.
  const { sync } = basket;
  useEffect(() => {
    if (store) sync(store.categories.flatMap((c) => c.products));
  }, [store, sync]);

  // The fee grows with the items (backlog R4); the server quotes it, never this screen.
  const deliveryQuote = useDeliveryQuote(store?.id, basket.count);
  const orderTotal = deliveryQuote ? basket.subtotal + Number(deliveryQuote.fee) : null;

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
          items: basket.items.map((c) => ({ productId: c.product.id, quantity: c.qty })),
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
      basket.clear();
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

  const categories = useMemo(() => store?.categories.filter((c) => c.products.length > 0) ?? [], [store]);
  const products = useMemo(
    () => categories.filter((c) => category === "All" || c.name === category).flatMap((c) => c.products),
    [categories, category],
  );

  const cardWidth = Math.min(260, Math.floor((width - 2 * space.xl - GAP) / 2));
  const { edge, back: backTop } = useShopFront();
  // Where the row of kinds rests on the page: known once the sign and any notice are laid out.
  const [chipsAt, setChipsAt] = useState<number | null>(null);
  const shelf = useRef<FlatList<Product>>(null);
  const stay = useStay(chipsAt ?? 0, backTop + (BACK - size.touch) / 2, ASIDE);
  const choose = (kind: string) => {
    setCategory(kind);
    // From far down one shelf to the start of the next.
    if (stay.stopped()) shelf.current?.scrollToOffset({ offset: stay.way, animated: false });
  };
  const back = () => (router.canGoBack() ? router.back() : router.replace("/(tabs)/stores" as never));

  const add = useCallback((product: Product, picture: ViewInstance | null) => {
    basket.add(product);
    const photo = product.photos?.[0];
    void fly(picture, count.current, photo ? productPhotoUrl(photo.id) : null);
  }, [basket.add, fly]);

  if (loading) {
    return (
      <View style={styles.container}>
        <View accessibilityLabel="Loading the store" accessibilityRole="progressbar"><ShopFront name=" " about=" "><View style={{ height: 31 }} /></ShopFront></View>
        <View style={[styles.row, { paddingTop: space.xxxl, flexWrap: "wrap" }]}>
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} width={cardWidth} height={cardWidth * 1.35} rounded={radius.xl} />)}
        </View>
        <ShopRoof onBack={back} />
      </View>
    );
  }

  if (!store) {
    return (
      <View style={[styles.container, { paddingTop: edge + space.xxxl }]}>
        <EmptyState
          icon="storefront-outline"
          title="This store is not available"
          body="It may have closed for good, or the link is out of date."
          action={{ title: "See other stores", onPress: () => router.replace("/(tabs)/stores" as never) }}
        />
        <ShopRoof onBack={back} />
      </View>
    );
  }

  const minimum = Number(store.minimumOrder);
  const shortOfMinimum = Math.max(0, minimum - basket.subtotal);
  const closed = !store.isOpen;
  const some = basket.count > 0;
  const kinds = categories.length > 1;

  return (
    <View style={styles.container}>
      <Animated.FlatList
        ref={shelf}
        onScroll={stay.onScroll}
        scrollEventThrottle={16}
        data={products}
        keyExtractor={(p) => p.id}
        numColumns={2}
        columnWrapperStyle={styles.row}
        contentContainerStyle={{ paddingBottom: some ? 140 + insets.bottom : space.xxxl + insets.bottom, gap: GAP }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={refresh} progressViewOffset={edge} tintColor={color.live} colors={[color.live]} progressBackgroundColor={color.deep} />
        }
        ListHeaderComponent={
          <View>
            <ShopFront name={store.name} about={store.description}>
              <Fact icon="time-outline" text={hoursLine(store)} />
              <Fact icon="bicycle-outline" text={`From ${shortRands(store.deliveryFee)}`} spoken={`Delivery from ${shortRands(store.deliveryFee)}`} />
              <Fact icon="bag-outline" text={`Minimum ${shortRands(minimum)}`} />
            </ShopFront>
            {closed ? (
              <Banner
                tone="warn"
                title="Closed right now"
                body={store.openTime ? `You can look at the menu. Orders open again at ${store.openTime}.` : "You can look at the menu, but it takes no orders now."}
                style={styles.notice}
              />
            ) : null}
            {/* The row itself is drawn over the shelf, below: this keeps its place. */}
            <View style={{ height: kinds ? space.lg + size.touch + 2 : space.lg }} onLayout={(e) => setChipsAt(e.nativeEvent.layout.y + space.lg)} />
          </View>
        }
        renderItem={({ item, index }) => (
          <Rise index={Math.min(index, 5)}>
            <ProductCard
              product={item}
              width={cardWidth}
              qty={basket.qtyOf(item.id)}
              unavailable={closed || !item.isAvailable}
              onOpen={(picture) =>
                void openProduct(router, store.id, { id: item.id, name: item.name, price: item.price, photos: item.photos ?? [] }, picture, "store")
              }
              onAdd={(picture) => add(item, picture)}
              onRemove={() => basket.removeOne(item)}
            />
          </Rise>
        )}
        ListEmptyComponent={
          <EmptyState icon="fast-food-outline" title="No products yet" body="This store has not added its menu yet." compact />
        }
      />

      {kinds && chipsAt !== null ? (
        <>
          <Animated.View style={[styles.chipGround, { height: backTop + BACK + space.sm }, stay.ground]} pointerEvents="none" />
          <Animated.View style={[styles.chipRow, stay.row]}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} accessibilityRole="tablist">
              {["All", ...categories.map((c) => c.name)].map((c) => {
                const on = c === category;
                return (
                  <Pressable key={c} style={[styles.chip, on && styles.chipOn]} onPress={() => choose(c)} accessibilityRole="tab" accessibilityState={{ selected: on }}>
                    <Text style={[styles.chipText, on && { color: color.canvas }]}>{c}</Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </Animated.View>
        </>
      ) : null}
      <ShopRoof onBack={back} />

      <SlideUp visible={some} distance={120} style={[styles.basketBox, { bottom: Math.max(insets.bottom, space.lg) + space.xs }]}>
        <PressScale
          testID="view-basket"
          style={styles.basket}
          onPress={() => setCheckoutOpen(true)}
          disabled={!some || shortOfMinimum > 0}
          accessibilityRole="button"
          accessibilityState={{ disabled: !some || shortOfMinimum > 0 }}
          accessibilityLabel={
            shortOfMinimum > 0
              ? `${basket.count} in your basket. Add ${rands(shortOfMinimum)} more to reach this store's minimum.`
              : `View basket, ${basket.count} item${basket.count === 1 ? "" : "s"}${orderTotal === null ? "" : `, ${rands(orderTotal)}`}`
          }
        >
          <CountBadge ref={count} count={basket.count} />
          <View style={{ flex: 1 }}>
            <Text style={styles.basketTitle} maxFontSizeMultiplier={1.2}>View basket</Text>
            <Text style={styles.basketSub} numberOfLines={2} maxFontSizeMultiplier={1.2}>
              {shortOfMinimum > 0
                ? `Add ${rands(shortOfMinimum)} more to reach the ${shortRands(minimum)} minimum`
                : deliveryQuote ? `Includes ${rands(deliveryQuote.fee)} delivery` : "Working out the delivery fee"}
            </Text>
          </View>
          <Text style={styles.basketTotal} maxFontSizeMultiplier={1.2}>{rands(orderTotal ?? basket.subtotal)}</Text>
        </PressScale>
      </SlideUp>
      {layer}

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
            {basket.items.map(({ product, qty }) => (
              <View key={product.id} style={styles.cartLine}>
                <View style={styles.cartQty}><Text style={styles.cartQtyText}>{qty}</Text></View>
                <Text style={[type.body, { flex: 1, color: color.ink }]} numberOfLines={1}>{product.name}</Text>
                <Text style={styles.cartLinePrice}>{rands(Number(product.price) * qty)}</Text>
              </View>
            ))}
            <Divider />
            <View style={{ paddingVertical: space.sm }}>
              <KeyValue label="Subtotal" value={rands(basket.subtotal)} />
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
    </View>
  );
}

/** The stepper sits beside the pressable, not inside it, so a screen reader reaches both. */
function ProductCard({ product, width, qty, unavailable, onOpen, onAdd, onRemove }: {
  product: Product;
  width: number;
  qty: number;
  unavailable: boolean;
  onOpen: (picture: ViewInstance | null) => void;
  onAdd: (picture: ViewInstance | null) => void;
  onRemove: () => void;
}) {
  const picture = useRef<ViewInstance>(null);
  const tall = Math.round(width * 0.76);
  return (
    <View style={{ width, flex: 1 }}>
      <PressScale
        containerStyle={{ flex: 1 }}
        style={styles.card}
        onPress={() => onOpen(picture.current)}
        accessibilityRole="button"
        accessibilityLabel={`${product.name}, ${rands(product.price)}. ${product.description ?? ""}${product.isAvailable ? "" : " Sold out."}`}
        testID={`product-${product.id}`}
      >
        <View style={styles.cardClip}>
          <View ref={picture} collapsable={false}><ProductPicture photo={product.photos?.[0]} style={{ height: tall }} /></View>
          <View style={styles.cardBody}>
            <Text style={styles.cardName} numberOfLines={2}>{product.name}</Text>
            {product.description ? <Text style={styles.cardAbout} numberOfLines={2}>{product.description}</Text> : null}
            <Text style={styles.cardPrice}>{product.isAvailable ? rands(product.price) : "Sold out"}</Text>
          </View>
        </View>
      </PressScale>
      <View style={[styles.step, { top: tall - 24 }]}>
        <Stepper name={product.name} qty={qty} onAdd={() => onAdd(picture.current)} onRemove={onRemove} disabled={unavailable} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Clipped: the row of kinds moves aside past the right edge, and in a browser that would widen the page.
  container: { flex: 1, backgroundColor: color.surface, overflow: "hidden" },
  notice: { marginHorizontal: space.xl, marginTop: space.lg },
  chipGround: { position: "absolute", top: 0, left: 0, right: 0, backgroundColor: color.surface },
  chipRow: { position: "absolute", top: 0, left: 0, right: 0 },
  // The last kind can still be brought clear of the edge once the row has moved aside.
  chips: { gap: space.sm, paddingLeft: space.xl, paddingRight: space.xl + ASIDE },
  chip: { height: size.touch, paddingHorizontal: 18, borderRadius: radius.pill, backgroundColor: color.canvas, justifyContent: "center" },
  chipOn: { backgroundColor: color.deep },
  chipText: { fontSize: 15, fontWeight: "600", color: color.ink },
  row: { flexDirection: "row", gap: GAP, paddingHorizontal: space.xl },
  // Two views: iOS drops the shadow of a view that clips its picture's corners.
  card: { flexGrow: 1, borderRadius: radius.xl, backgroundColor: color.canvas, ...shadow.card },
  cardClip: { borderRadius: radius.xl, overflow: "hidden", flexGrow: 1 },
  cardBody: { flexGrow: 1, paddingHorizontal: 14, paddingTop: space.xxl, paddingBottom: 14 },
  cardName: { fontSize: 16, lineHeight: 20, fontWeight: "700", color: color.ink },
  cardAbout: { ...type.caption, fontSize: 13, lineHeight: 17, marginTop: 3 },
  cardPrice: { ...type.amount, fontSize: 18, marginTop: space.sm },
  step: { position: "absolute", right: space.sm },
  basketBox: { position: "absolute", left: space.lg, right: space.lg },
  basket: {
    minHeight: 66, borderRadius: radius.pill, backgroundColor: color.deep, flexDirection: "row", alignItems: "center",
    gap: 13, paddingLeft: 9, paddingRight: space.xl + 4, ...shadow.float,
  },
  basketTitle: { fontSize: 17, lineHeight: 21, fontWeight: "700", color: color.canvas },
  basketSub: { fontSize: 12.5, lineHeight: 16, color: color.onInkMuted },
  basketTotal: { ...type.amount, fontSize: 19, color: color.canvas },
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
