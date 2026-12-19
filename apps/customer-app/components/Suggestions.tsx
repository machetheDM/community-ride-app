import React, { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, Pressable, ScrollView } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { api } from "@/lib/request";
import { color, radius, rands, space, type, shadow } from "@/constants/theme";
import { Badge, Card, SectionHeader, Skeleton } from "@/components/ui";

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

function ItemCard({ name, storeName, price, note, onPress }: { name: string; storeName: string; price: number; note: string; onPress: () => void }) {
  return (
    <Pressable
      style={({ pressed }) => [styles.item, pressed && { backgroundColor: color.sunken }]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${name} from ${storeName}, ${rands(price)}. ${note}`}
    >
      <Text style={styles.itemName} numberOfLines={2}>{name}</Text>
      <Text style={styles.itemStore} numberOfLines={1}>{storeName}</Text>
      <View style={styles.itemFoot}>
        <Text style={type.bodyStrong}>{rands(price)}</Text>
        <Text style={styles.itemNote} numberOfLines={1}>{note}</Text>
      </View>
    </Pressable>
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

  const openStore = (storeId: string) => router.push({ pathname: "/store/[id]", params: { id: storeId } });

  if (loading) {
    return (
      <View style={styles.block}>
        <Skeleton width="40%" height={16} style={{ marginHorizontal: space.xl }} />
        <View style={styles.row}>
          {[0, 1].map((i) => <Skeleton key={i} width={168} height={104} rounded={radius.lg} />)}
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
          <SectionHeader title="Popular now near you" />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
            {popular.items.map((i) => (
              <ItemCard
                key={i.productId}
                name={i.name}
                storeName={i.storeName}
                price={i.price}
                note={i.lastHour ? `${i.lastHour} orders this hour` : `${i.lastDay} orders today`}
                onPress={() => openStore(i.storeId)}
              />
            ))}
          </ScrollView>
          <BasisLine basis={popular.basis} />
        </View>
      ) : null}

      {like && likeItems.length > 0 ? (
        <View style={styles.block} testID="you-might-like">
          <SectionHeader title="You might like" />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
            {like.favourites.map((i) => (
              <ItemCard key={i.productId} name={i.name} storeName={i.storeName} price={i.price} note="You order this often" onPress={() => openStore(i.storeId)} />
            ))}
            {like.alsoBought.map((i) => (
              <ItemCard
                key={i.productId}
                name={i.name}
                storeName={i.storeName}
                price={i.price}
                note="Often ordered with your usual"
                onPress={() => openStore(i.storeId)}
              />
            ))}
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

const styles = StyleSheet.create({
  block: { marginTop: space.lg },
  row: { flexDirection: "row", paddingHorizontal: space.xl, gap: space.md, marginTop: space.sm },
  item: {
    width: 168,
    minHeight: 104,
    padding: space.md,
    borderRadius: radius.xl,
    backgroundColor: color.canvas,
    justifyContent: "space-between",
    ...shadow.card,
  },
  itemName: { fontSize: 15, fontWeight: "700", color: color.ink },
  itemStore: { ...type.caption, marginTop: 2 },
  itemFoot: { marginTop: space.sm, gap: 2 },
  itemNote: { ...type.caption, color: color.brand },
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
