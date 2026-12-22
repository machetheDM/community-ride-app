import React, { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet, ScrollView, useWindowDimensions, type ViewInstance } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { api } from "@/lib/request";
import { color, radius, rands, space, type, shadow } from "@/constants/theme";
import { Badge, Card, PressScale, Rise, SectionHeader, Skeleton } from "@/components/ui";
import { ProductPicture } from "@/components/ProductPhotos";
import { headline } from "@/constants/fonts";
import { openProduct } from "@/lib/open-product";

/**
 * "Popular now", "You might like" and "Ride to work" on the home screen (backlog R5).
 *
 * Every block shows the server's own `basis` line under it, which says what
 * produced it: a count or a rule. Nothing here is a model, and nothing says AI.
 * "You might like" and "Ride to work" appear only with marketing consent; without
 * it the server reads nothing and the home screen offers the switch instead.
 */

interface Basis {
  kind: "count" | "rule";
  rule: string;
  label: string;
}

interface PopularItem {
  productId: string;
  name: string;
  price: number;
  storeId: string;
  storeName: string;
  /** The store's first approved photo, or null when it has none. */
  photoId: string | null;
  lastHour: number | null;
  lastDay: number;
}

interface Popular {
  basis: Basis;
  items: PopularItem[];
}

interface Suggested {
  productId: string;
  name: string;
  price: number;
  storeId: string;
  storeName: string;
  photoId: string | null;
  storeOpen: boolean;
  together?: number;
}

interface ForYouData {
  marketingConsent: boolean;
  youMightLike: { basis: Basis; favourites: Suggested[]; alsoBought: Suggested[] } | null;
  rideToWork: {
    basis: Basis;
    habit: {
      usualTime: string;
      matchedDays: number;
      pickup: { lat: number; lng: number; address: string };
      dropoff: { lat: number; lng: number; address: string };
    } | null;
  } | null;
}

function BasisLine({ basis }: { basis: Basis }) {
  return (
    <View style={styles.basis} accessibilityLabel={`How this is worked out: ${basis.label}`}>
      <Ionicons name="information-circle-outline" size={14} color={color.subtle} />
      <Text style={styles.basisText}>{basis.label}</Text>
    </View>
  );
}

/** One item with its store's own photo. Pressing it opens the item's page out of the photo. */
function ItemCard({ item, note, width }: { item: PopularItem | Suggested; note: string; width: number }) {
  const router = useRouter();
  const picture = useRef<ViewInstance>(null);
  const photos = item.photoId ? [{ id: item.photoId }] : [];
  return (
    <PressScale
      style={[styles.item, { width }]}
      onPress={() => void openProduct(router, item.storeId, { id: item.productId, name: item.name, price: item.price, photos }, picture.current, "home")}
      accessibilityRole="button"
      accessibilityLabel={`${item.name} from ${item.storeName}, ${rands(item.price)}. ${note}`}
    >
      <View style={styles.itemClip}>
        <View ref={picture} collapsable={false}><ProductPicture photo={photos[0]} style={{ height: Math.round(width * 0.76) }} /></View>
        <View style={styles.itemBody}>
          <Text style={styles.itemName} numberOfLines={2}>{item.name}</Text>
          <Text style={styles.itemStore} numberOfLines={1}>{item.storeName}</Text>
          <View style={styles.itemFoot}>
            <Text style={styles.itemPrice}>{rands(item.price)}</Text>
            <View style={styles.itemGo}><Ionicons name="arrow-forward" size={20} color={color.brandStrong} /></View>
          </View>
          <Text style={type.caption} numberOfLines={1}>{note}</Text>
        </View>
      </View>
    </PressScale>
  );
}

/** `refreshKey` changes when the home screen is pulled down. */
export function Suggestions({ token, refreshKey }: { token: string | null; refreshKey: number }) {
  const router = useRouter();
  const [popular, setPopular] = useState<Popular | null>(null);
  const [forYou, setForYou] = useState<ForYouData | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!token) return;
    const [p, f] = await Promise.all([
      api<Popular>(token, "/api/suggestions/popular"),
      api<ForYouData>(token, "/api/suggestions/for-you"),
    ]);
    setPopular(p.data);
    setForYou(f.data);
    setLoading(false);
  }, [token]);

  useEffect(() => { load(); }, [load, refreshKey]);

  // Two to a row, like a store's own shelf; on a wide screen a card stays a card.
  const { width: screen } = useWindowDimensions();
  const half = Math.min(220, Math.floor((screen - 2 * space.xl - GAP) / 2));

  if (loading) {
    return (
      <View style={styles.block}>
        <Skeleton width="40%" height={16} style={{ marginHorizontal: space.xl }} />
        <View style={styles.row}>
          {[0, 1].map((i) => <Skeleton key={i} width={half} height={Math.round(half * 1.4)} rounded={radius.xl} />)}
        </View>
      </View>
    );
  }

  const ride = forYou?.rideToWork?.habit ?? null;
  const like = forYou?.youMightLike ?? null;
  const likeItems = like ? [...like.favourites, ...like.alsoBought] : [];

  return (
    <View>
      {ride && forYou?.rideToWork ? (
        <View style={styles.block}>
          <Card
            tone="raised"
            style={styles.rideCard}
            onPress={() =>
              router.push({
                pathname: "/ride/book",
                params: {
                  dropoffAddress: ride.dropoff.address,
                  dropoffLat: String(ride.dropoff.lat),
                  dropoffLng: String(ride.dropoff.lng),
                },
              } as never)
            }
            accessibilityLabel={`Ride to ${ride.dropoff.address}. You usually ask around ${ride.usualTime} on weekdays.`}
            testID="ride-to-work"
          >
            <View style={styles.rideIcon}>
              <Ionicons name="briefcase-outline" size={20} color={color.onInk} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={type.overline}>Your usual weekday ride</Text>
              <Text style={type.heading} numberOfLines={1}>To {ride.dropoff.address}</Text>
              <Text style={type.caption}>Around {ride.usualTime}, from {ride.pickup.address}</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={color.ink} />
          </Card>
          <BasisLine basis={forYou.rideToWork.basis} />
        </View>
      ) : null}

      {popular && popular.items.length > 0 ? (
        <View style={styles.block} testID="popular-now">
          <SectionHeader title="Popular now" titleStyle={styles.heading} action="All stores" onAction={() => router.push("/(tabs)/stores" as never)} style={styles.head} />
          <View style={styles.grid}>
            {popular.items.slice(0, 4).map((i, n) => (
              <Rise key={i.productId} index={n}>
                <ItemCard item={i} width={half} note={i.lastHour ? `${i.lastHour} orders in the last hour` : `${i.lastDay} orders in the last day`} />
              </Rise>
            ))}
          </View>
          <BasisLine basis={popular.basis} />
        </View>
      ) : null}

      {like && likeItems.length > 0 ? (
        <View style={styles.block} testID="you-might-like">
          <SectionHeader title="You might like" titleStyle={styles.heading} style={styles.head} />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
            {like.favourites.map((i) => <ItemCard key={i.productId} item={i} width={half} note="You order this often" />)}
            {like.alsoBought.map((i) => <ItemCard key={i.productId} item={i} width={half} note="Often ordered with your usual" />)}
          </ScrollView>
          <BasisLine basis={like.basis} />
        </View>
      ) : null}

      {forYou && !forYou.marketingConsent ? (
        <Card tone="raised" style={styles.invite} onPress={() => router.push("/(tabs)/profile" as never)} testID="suggestions-invite">
          <View style={{ flex: 1, gap: space.xs }}>
            <Badge label="Off" tone="neutral" />
            <Text style={type.heading}>Reminders and suggestions</Text>
            <Text style={type.caption}>
              Turn on in your profile to get a reminder when you usually order, and suggestions from your own orders.
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={20} color={color.ink} />
        </Card>
      ) : null}
    </View>
  );
}

const GAP = 14;

const styles = StyleSheet.create({
  block: { marginTop: space.lg },
  head: { marginTop: space.sm },
  heading: { ...headline, fontSize: 21, lineHeight: 27, letterSpacing: -0.5 },
  row: { flexDirection: "row", paddingHorizontal: space.xl, paddingBottom: space.sm, gap: GAP },
  grid: { flexDirection: "row", flexWrap: "wrap", paddingHorizontal: space.xl, gap: GAP },
  // Two views: iOS drops the shadow of a view that clips its picture's corners.
  item: { borderRadius: radius.xl, backgroundColor: color.canvas, ...shadow.card },
  itemClip: { borderRadius: radius.xl, overflow: "hidden" },
  itemBody: { padding: space.md, paddingLeft: 14 },
  itemName: { fontSize: 16, lineHeight: 20, fontWeight: "700", color: color.ink },
  itemStore: { ...type.caption, fontSize: 13, lineHeight: 17, marginTop: 2 },
  itemFoot: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginVertical: space.xs },
  itemPrice: { ...type.amount, fontSize: 18 },
  itemGo: { width: 40, height: 40, borderRadius: radius.pill, backgroundColor: color.brandSoft, alignItems: "center", justifyContent: "center" },
  basis: { flexDirection: "row", gap: space.xs, alignItems: "flex-start", paddingHorizontal: space.xl, marginTop: space.sm },
  basisText: { ...type.caption, color: color.subtle, flex: 1 },
  rideCard: { flexDirection: "row", alignItems: "center", gap: space.md, marginHorizontal: space.xl },
  rideIcon: {
    width: 44,
    height: 44,
    borderRadius: radius.md,
    backgroundColor: color.ink,
    alignItems: "center",
    justifyContent: "center",
  },
  invite: { flexDirection: "row", alignItems: "center", gap: space.md, marginHorizontal: space.xl, marginTop: space.xl },
});
