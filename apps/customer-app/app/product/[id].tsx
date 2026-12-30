import React, { useCallback, useEffect, useRef, useState } from "react";
import { Animated, BackHandler, FlatList, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions, type ViewInstance } from "react-native";
import Svg, { Path } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { PageGround } from "@/components/brand/PageGround";
import { CountBadge } from "@/components/brand/CountBadge";
import { DeliveryFeeLine, useDeliveryQuote } from "@/components/DeliveryFeeQuote";
import { PhotoGallery, ProductPicture, productPhotoUrl, type ProductPhotoRef } from "@/components/ProductPhotos";
import { Stepper } from "@/components/Stepper";
import { Banner, Button, EmptyState, RollNumber, Skeleton, useFly, useTravel } from "@/components/ui";
import { headline } from "@/constants/fonts";
import { color, radius, rands, shadow, space, type } from "@/constants/theme";
import { MAX_QTY, useBasket } from "@/context/BasketContext";
import { pressedProduct } from "@/lib/open-product";
import { findProduct, hoursLine, useStore } from "@/lib/stores";

/**
 * One product (the owner's choice, 22 December 2026). It grows out of the card that was pressed
 * (`useTravel`) and goes back into it. Only what the server sent is shown: the store's own
 * approved photos, its words and hours, and the delivery fee it quotes for the count chosen.
 */
export default function ProductScreen() {
  const { id, storeId, via } = useLocalSearchParams<{ id: string; storeId: string; via?: string }>();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [pressed] = useState(() => pressedProduct(id));
  const { store, loading } = useStore(storeId);
  const basket = useBasket(storeId);
  const product = findProduct(store, id);
  const [qty, setQty] = useState(1);
  const [page, setPage] = useState(0);
  const [gallery, setGallery] = useState(false);
  const [added, setAdded] = useState(false);
  const travel = useTravel(pressed?.from ?? null, width);
  const picture = useRef<ViewInstance>(null);
  const bag = useRef<ViewInstance>(null);
  const { fly, layer } = useFly();

  const back = useCallback(() => {
    if (!router.canGoBack()) { router.replace("/(tabs)" as never); return; }
    travel.close(() => router.back());
  }, [router, travel.close]);

  // Android's own back goes the same way: into the card.
  useEffect(() => {
    if (Platform.OS !== "android") return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { back(); return true; });
    return () => sub.remove();
  }, [back]);

  useEffect(() => {
    if (!added) return;
    const timer = setTimeout(() => setAdded(false), 1100);
    return () => clearTimeout(timer);
  }, [added]);

  const name = product?.name ?? pressed?.preview.name ?? "";
  const price = product?.price ?? pressed?.preview.price;
  const photos: ProductPhotoRef[] = product?.photos ?? pressed?.preview.photos ?? [];
  const pictureHeight = Math.round(Math.min(width * 1.16, height * 0.54));
  // The fee for what this basket would hold with these in it: the number checkout will show.
  const items = basket.count + qty;
  const quote = useDeliveryQuote(product ? storeId : undefined, items);
  const goods = basket.subtotal + Number(price ?? 0) * qty;
  const closed = store ? !store.isOpen : false;
  const canAdd = Boolean(product?.isAvailable) && !closed && basket.qtyOf(id) + qty <= MAX_QTY;

  const add = () => {
    if (!product) return;
    basket.add(product, qty);
    setAdded(true);
    void fly(picture.current, bag.current, photos[0] ? productPhotoUrl(photos[0].id) : null);
  };

  const openBasket = () => {
    // From the store, its basket bar is right underneath; from home, the store is one step on.
    if (via === "store") back();
    else router.replace({ pathname: "/store/[id]", params: { id: storeId } });
  };

  if (!product && !loading) {
    return (
      <View style={[styles.gone, { paddingTop: insets.top + space.xxxl }]}>
        <PageGround scene="shops" />
        <EmptyState
          icon="fast-food-outline"
          title="This is not on the menu now"
          body="The store may have sold out, or taken it off."
          action={{ title: "Go back", onPress: back }}
        />
      </View>
    );
  }

  return (
    <View style={styles.page}>
      <Animated.View style={[StyleSheet.absoluteFill, styles.cover, travel.cover]} />
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 110 + insets.bottom }}>
        <Animated.View style={[{ width, height: pictureHeight }, travel.picture]}>
          <View ref={picture} collapsable={false} style={StyleSheet.absoluteFill}>
            {photos.length > 0 ? (
              <FlatList
                data={photos}
                keyExtractor={(p) => p.id}
                horizontal
                pagingEnabled
                showsHorizontalScrollIndicator={false}
                scrollEventThrottle={32}
                onScroll={(e) => setPage(Math.max(0, Math.min(photos.length - 1, Math.round(e.nativeEvent.contentOffset.x / width))))}
                getItemLayout={(_, i) => ({ length: width, offset: width * i, index: i })}
                renderItem={({ item, index }) => (
                  <Pressable
                    onPress={() => setGallery(true)}
                    accessibilityRole="imagebutton"
                    accessibilityLabel={`${name}, photo ${index + 1} of ${photos.length}. Open it full screen.`}
                  >
                    <ProductPicture photo={item} stripes={11} style={{ width, height: pictureHeight }} />
                  </Pressable>
                )}
              />
            ) : (
              <ProductPicture photo={undefined} stripes={11} style={{ width, height: pictureHeight }} />
            )}
          </View>
        </Animated.View>

        <Animated.View style={[styles.sheet, travel.rest]}>
          <Curve width={width} />
          <View style={styles.body}>
            {photos.length > 1 ? (
              <View style={styles.dots} accessible accessibilityLabel={`Photo ${page + 1} of ${photos.length}`}>
                {photos.map((p, i) => <View key={p.id} style={[styles.dot, i === page && styles.dotOn]} />)}
              </View>
            ) : null}
            <View style={styles.titleRow}>
              <Text style={styles.name} accessibilityRole="header" maxFontSizeMultiplier={1.3}>{name}</Text>
              <Text style={styles.price} maxFontSizeMultiplier={1.3}>{rands(price)}</Text>
            </View>
            {store ? (
              <View style={styles.facts}>
                <View style={styles.fact}><Ionicons name="storefront-outline" size={17} color={color.ink} /><Text style={styles.factText}>{store.name}</Text></View>
                <View style={styles.fact}><Ionicons name="time-outline" size={17} color={color.ink} /><Text style={styles.factText}>{hoursLine(store)}</Text></View>
              </View>
            ) : <Skeleton width="60%" height={16} style={{ marginTop: space.md }} />}
            {closed ? (
              <Banner tone="warn" title="Closed right now" body={store?.openTime ? `Orders open again at ${store.openTime}.` : "This store takes no orders now."} style={{ marginTop: space.md }} />
            ) : null}
            {product?.description ? (
              <>
                <Text style={styles.heading}>About this item</Text>
                <Text style={type.body}>{product.description}</Text>
              </>
            ) : null}
            {product && !closed ? (
              <View style={styles.sums}>
                <Text style={type.caption}>
                  {basket.count > 0
                    ? `With the ${basket.count} already in your basket, ${items} items in one delivery`
                    : `${qty} item${qty === 1 ? "" : "s"} in one delivery`}
                </Text>
                <DeliveryFeeLine quote={quote} />
                <View style={styles.total}>
                  <Text style={type.bodyStrong}>To pay in cash</Text>
                  {quote ? <RollNumber value={goods + Number(quote.fee)} style={type.amount}>{rands(goods + Number(quote.fee))}</RollNumber> : <Skeleton width={72} height={18} />}
                </View>
              </View>
            ) : null}
          </View>
        </Animated.View>
      </ScrollView>

      <Animated.View style={[styles.bar, { top: insets.top + space.sm }, { opacity: travel.rest.opacity }]}>
        <Round icon="chevron-back" label="Back" onPress={back} />
        <View>
          <Round icon="bag-handle-outline" label={basket.count > 0 ? `Your basket, ${basket.count} items` : "Your basket is empty"} onPress={openBasket} />
          <View ref={bag} collapsable={false} style={styles.bagCount} pointerEvents="none">
            {basket.count > 0 ? <CountBadge count={basket.count} size={24} /> : null}
          </View>
        </View>
      </Animated.View>

      <Animated.View style={[styles.foot, { paddingBottom: Math.max(insets.bottom, space.lg) + space.xs }, travel.rest]}>
        <Stepper name={name} qty={qty} min={1} wide onAdd={() => setQty((q) => Math.min(MAX_QTY, q + 1))} onRemove={() => setQty((q) => Math.max(1, q - 1))} />
        <Button
          testID="add-to-basket"
          title={added ? "Added" : `Add ${qty} to basket`}
          icon={added ? "checkmark" : undefined}
          onPress={add}
          disabled={!canAdd}
          fullWidth={false}
          style={styles.addButton}
        />
      </Animated.View>
      {layer}

      <PhotoGallery visible={gallery} title={name} photos={photos} onClose={() => setGallery(false)} />
    </View>
  );
}

function Round({ icon, label, onPress }: { icon: React.ComponentProps<typeof Ionicons>["name"]; label: string; onPress: () => void }) {
  return (
    <Pressable style={({ pressed }) => [styles.round, pressed && { transform: [{ scale: 0.94 }] }]} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
      <Ionicons name={icon} size={22} color={color.ink} />
    </Pressable>
  );
}

const CURVE = 74;
/** The page's top edge as a stretch of route: a green road with the live line on it. */
const Curve = React.memo(function Curve({ width }: { width: number }) {
  const line = `M-24 2Q${width / 2} 124 ${width + 24} 2`;
  return (
    <View style={styles.curve} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={width} height={CURVE}>
        <Path d={`M0 15Q${width / 2} 119 ${width} 15V${CURVE}H0Z`} fill={color.canvas} />
        <Path d={line} fill="none" stroke={color.brand} strokeWidth={16} />
        <Path d={line} fill="none" stroke={color.live} strokeWidth={4} />
      </Svg>
    </View>
  );
});

const styles = StyleSheet.create({
  page: { flex: 1 },
  gone: { flex: 1, backgroundColor: color.surface },
  cover: { backgroundColor: color.canvas },
  sheet: { marginTop: -CURVE, backgroundColor: "transparent" },
  curve: { height: CURVE },
  body: { backgroundColor: color.canvas, paddingHorizontal: 22, minHeight: 320 },
  dots: { flexDirection: "row", gap: 6, justifyContent: "center", marginBottom: space.sm },
  dot: { width: 16, height: 7, borderRadius: 4, backgroundColor: color.lineStrong },
  dotOn: { width: 34, backgroundColor: color.brand },
  titleRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: space.lg, marginTop: space.xs },
  name: { ...headline, flex: 1, fontSize: 32, lineHeight: 35, letterSpacing: -1.2, color: color.ink },
  price: { ...headline, fontSize: 28, lineHeight: 35, letterSpacing: -0.9, color: color.ink, fontVariant: ["tabular-nums"] },
  facts: { flexDirection: "row", flexWrap: "wrap", columnGap: 18, rowGap: 4, marginTop: space.sm },
  fact: { flexDirection: "row", alignItems: "center", gap: 6 },
  factText: { fontSize: 14.5, lineHeight: 20, fontWeight: "500", color: color.ink },
  heading: { ...headline, fontSize: 18, lineHeight: 24, letterSpacing: -0.3, color: color.ink, marginTop: space.lg },
  sums: { marginTop: space.lg, paddingTop: space.md, borderTopWidth: 1, borderTopColor: color.line },
  total: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: space.xs },
  bar: { position: "absolute", left: space.xl, right: space.xl, flexDirection: "row", justifyContent: "space-between" },
  round: { width: 46, height: 46, borderRadius: radius.pill, backgroundColor: color.canvas, alignItems: "center", justifyContent: "center", ...shadow.float },
  bagCount: { position: "absolute", top: -6, right: -6, minWidth: 24, height: 24 },
  foot: {
    position: "absolute", left: 0, right: 0, bottom: 0, flexDirection: "row", gap: space.md, alignItems: "center",
    paddingHorizontal: space.xl, paddingTop: space.md, backgroundColor: color.canvas, ...shadow.raised,
  },
  addButton: { flex: 1, height: 58, paddingHorizontal: space.md },
});
