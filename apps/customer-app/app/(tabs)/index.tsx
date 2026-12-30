import React, { useState, useCallback } from "react";
import { View, Text, StyleSheet, Pressable, ScrollView, RefreshControl, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { useAuth } from "@/context/AuthContext";
import { useServices } from "@/context/ServicesContext";
import { useSplashGone } from "@/context/SplashContext";
import { useLightStatusBar } from "@/hooks/useStatusBar";
import { API_URL } from "@/constants/api";
import { authFetch } from "@/lib/session";
import { AREA, BRAND } from "@/constants/brand";
import { headline } from "@/constants/fonts";
import type { PictureName } from "@/constants/pictures";
import { color, radius, shadow, size, space, type } from "@/constants/theme";
import { Banner, Card, PressScale, PulseDot, Rise, SectionHeader, Skeleton, SlideUp, VehicleArt } from "@/components/ui";
import { DeepGround } from "@/components/brand/DeepGround";
import { OnGround } from "@/components/brand/PageGround";
import { KMark } from "@/components/brand/KMark";
import { homeLanding } from "@/components/brand/placement";
import { Picture } from "@/components/Picture";
import { OwnFace } from "@/components/ProfilePhoto";
import { StoreFront, type StoreCardData } from "@/components/StoreFront";
import { Suggestions } from "@/components/Suggestions";
import { useTabBarSpace } from "@/components/TabBar";

/** What the app does, in the order people use it: a ride first, then what the stores tab filters by. */
const TILES: { label: string; picture: PictureName; icon: React.ComponentProps<typeof Ionicons>["name"]; category?: string }[] = [
  { label: "Ride", picture: "tileRide", icon: "car-sport-outline" },
  { label: "Food", picture: "tileFood", icon: "restaurant-outline", category: "Food" },
  { label: "Grocery", picture: "tileGrocery", icon: "basket-outline", category: "Grocery" },
  { label: "Pharmacy", picture: "tilePharmacy", icon: "medkit-outline", category: "Pharmacy" },
  { label: "Fashion", picture: "tileFashion", icon: "shirt-outline", category: "Fashion" },
  { label: "Hardware", picture: "tileHardware", icon: "hammer-outline", category: "Hardware" },
];

const RIDE_STATUS_LABEL: Record<string, string> = {
  REQUESTED: "Finding you a driver",
  ACCEPTED: "Your driver is on the way",
  DRIVER_ARRIVED: "Your driver is outside",
  IN_PROGRESS: "On your way",
};

interface ActiveRide {
  id: string;
  status: string;
  dropoffAddress: string;
  driver?: { user: { name: string } } | null;
}

const BANNER_GAP = space.md;

export default function HomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const bottom = useTabBarSpace();
  const { user, token } = useAuth();
  const { rides, eventTrips } = useServices();
  const shown = String(useSplashGone());
  const [activeRide, setActiveRide] = useState<ActiveRide | null>(null);
  const [stores, setStores] = useState<StoreCardData[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [banner, setBanner] = useState(0);
  useLightStatusBar();

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const [rideRes, storeRes] = await Promise.all([
        authFetch(`${API_URL}/api/rides?active=true`, {}),
        fetch(`${API_URL}/api/stores`),
      ]);
      const rideJson = await rideRes.json();
      if (!rideJson.success) throw new Error("rides");
      setActiveRide((rideJson.data?.items ?? [])[0] ?? null);
      const storeJson = await storeRes.json();
      if (storeJson.success) setStores(storeJson.data);
      setFailed(false);
    } catch {
      // A ride already on the screen stays: no signal does not mean no ride.
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [token]);

  // Every time Home is opened, not only the first: a ride that ended or was cancelled must go.
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    setRefreshKey((k) => k + 1);
    await load();
    setRefreshing(false);
  }, [load]);

  const firstName = user?.name?.split(" ")[0];
  const landing = homeLanding(insets.top);
  const bannerWidth = Math.min(width - 52, 420);
  const openStores = (category?: string) =>
    router.push({ pathname: "/(tabs)/stores", params: category ? { category } : {} } as never);

  return (
    // The green ground's colour under the clock; the faded township behind the page itself.
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <OnGround scene="homes">
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[styles.content, { paddingBottom: bottom }]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={color.live} colors={[color.live]} progressBackgroundColor={color.deep} />
        }
      >
        <DeepGround width={width} edge={landing.edge - insets.top} dip={landing.dip} />

        <View style={styles.header}>
          <KMark size={landing.mark.size} label={BRAND} style={styles.mark} />
          <View style={{ flex: 1 }}>
            <Text style={styles.hello} numberOfLines={1} accessibilityRole="header" maxFontSizeMultiplier={1.3}>
              {firstName ? `Hi ${firstName}` : BRAND}
            </Text>
            <View style={styles.areaRow}>
              <Ionicons name="location" size={13} color={color.live} />
              <Text style={styles.area} numberOfLines={1} maxFontSizeMultiplier={1.3}>{AREA}</Text>
            </View>
          </View>
          <Round icon="chatbubble-ellipses-outline" label="Help" onPress={() => router.push("/help" as never)} />
          <Pressable
            style={({ pressed }) => pressed && styles.pressed}
            onPress={() => router.push("/(tabs)/profile" as never)}
            accessibilityRole="button"
            accessibilityLabel="Your profile"
          >
            <OwnFace size={46} tone="soft" />
          </Pressable>
        </View>

        <Rise key={`where-${shown}`} style={styles.where}>
          <PressScale
            containerStyle={{ flex: 1 }}
            style={styles.whereTo}
            onPress={() => (rides ? router.push("/ride/book" as never) : openStores())}
            accessibilityRole="button"
            accessibilityLabel={rides ? "Where to? Book a ride" : "What can we bring you? See the stores"}
          >
            <Ionicons name="search" size={20} color={color.ink} />
            <Text style={styles.whereToText}>{rides ? "Where to?" : "What can we bring you?"}</Text>
          </PressScale>
          {rides ? <PressScale
            style={styles.here}
            onPress={() => router.push({ pathname: "/ride/book", params: { here: "1" } } as never)}
            accessibilityRole="button"
            accessibilityLabel="Book a ride from my current location"
          >
            <View style={styles.hereHalo} />
            <View style={styles.hereDot}><Ionicons name="locate" size={24} color={color.ink} /></View>
          </PressScale> : null}
        </Rise>

        <View style={styles.belowCurve}>
          {failed ? (
            <Banner tone="danger" title={`Could not reach ${BRAND}`} body="Pull down to try again." style={styles.notice} />
          ) : null}

          {activeRide && (
            <SlideUp>
              <Card
                tone="ink"
                style={styles.liveCard}
                onPress={() => router.push({ pathname: "/ride/[id]", params: { id: activeRide.id } })}
                accessibilityLabel={`${RIDE_STATUS_LABEL[activeRide.status] ?? activeRide.status}. Open your ride.`}
              >
                <PulseDot tone="live" />
                <View style={{ flex: 1 }}>
                  <Text style={styles.liveTitle}>{RIDE_STATUS_LABEL[activeRide.status] ?? activeRide.status}</Text>
                  <Text style={styles.liveSub} numberOfLines={1}>To {activeRide.dropoffAddress}</Text>
                  {activeRide.driver && <Text style={styles.liveSub}>{activeRide.driver.user.name}</Text>}
                </View>
                <Ionicons name="chevron-forward" size={20} color={color.onInk} />
              </Card>
            </SlideUp>
          )}

          <Rise key={`banners-${shown}`} index={1}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              decelerationRate="fast"
              snapToInterval={bannerWidth + BANNER_GAP}
              contentContainerStyle={styles.banners}
              scrollEventThrottle={64}
              onScroll={(e) => setBanner(Math.round(e.nativeEvent.contentOffset.x / (bannerWidth + BANNER_GAP)))}
            >
              <Promo
                width={bannerWidth}
                tone="brand"
                kicker="Hungry?"
                title={"Kasi food,\nright at\nyour gate"}
                button="Order food"
                onPress={() => openStores("Food")}
                art={<Picture name="bannerFood" width={164} height={214}><VehicleArt type="SCOOTER" size={196} style={{ transform: [{ rotate: "38deg" }] }} /></Picture>}
              />
              {eventTrips ? <Promo
                width={bannerWidth}
                tone="deep"
                kicker="Group trips"
                title={"Going to\nan event?"}
                button="See events"
                onPress={() => router.push("/(tabs)/events" as never)}
                art={<Picture name="bannerMinibus" width={180} height={206}><VehicleArt type="MINIBUS" size={196} style={{ transform: [{ rotate: "38deg" }] }} /></Picture>}
              /> : <Promo
                width={bannerWidth}
                tone="deep"
                kicker="Out of milk?"
                title={"Groceries,\nbrought\nto you"}
                button="Shop groceries"
                onPress={() => openStores("Grocery")}
                art={<Picture name="basket" width={158} height={178}><Ionicons name="basket-outline" size={96} color={color.live} /></Picture>}
              />}
            </ScrollView>
            <View style={styles.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              {[0, 1].map((i) => <View key={i} style={[styles.dot, i === banner && styles.dotOn]} />)}
            </View>
          </Rise>

          <Rise key={`tiles-${shown}`} index={2}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tiles}>
              {TILES.filter((t) => t.category || rides).map((t) => (
                <PressScale
                  key={t.label}
                  style={styles.tile}
                  onPress={() => (t.category ? openStores(t.category) : router.push("/ride/book" as never))}
                  accessibilityRole="button"
                  accessibilityLabel={t.category ? `${t.label} stores` : "Book a ride"}
                >
                  <View style={styles.tileBox}>
                    <Picture name={t.picture} width={84} height={64}>
                      {t.category ? <Ionicons name={t.icon} size={30} color={color.brand} /> : <VehicleArt type="SEDAN" size={82} style={{ transform: [{ rotate: "72deg" }] }} />}
                    </Picture>
                  </View>
                  <Text style={styles.tileLabel} numberOfLines={1}>{t.label}</Text>
                </PressScale>
              ))}
            </ScrollView>
          </Rise>

          <Suggestions token={token} refreshKey={refreshKey} />

          <SectionHeader title="Stores near you" titleStyle={styles.heading} action="See all" onAction={() => openStores()} style={styles.section} />
          {loading ? (
            <View style={styles.storeRow}>
              {[0, 1].map((i) => (
                <View key={i} style={styles.store}>
                  <Skeleton height={124} rounded={radius.xl} />
                  <Skeleton width="70%" height={13} style={{ marginTop: space.sm }} />
                </View>
              ))}
            </View>
          ) : stores.length === 0 ? (
            <Text style={styles.emptyText}>
              {failed ? "The stores show up here once you are back online." : "No stores deliver here yet. When a store near you joins, it shows up here."}
            </Text>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.storeRow}>
              {stores.slice(0, 8).map((s, i) => (
                <Rise key={s.id} index={Math.min(i, 4)}>
                  <StoreFront store={s} style={styles.store} onPress={() => router.push({ pathname: "/store/[id]", params: { id: s.id } })} />
                </Rise>
              ))}
            </ScrollView>
          )}
        </View>
      </ScrollView>
      </OnGround>
    </View>
  );
}

function Round({ icon, label, onPress }: { icon: React.ComponentProps<typeof Ionicons>["name"]; label: string; onPress: () => void }) {
  return (
    <Pressable style={({ pressed }) => [styles.round, pressed && styles.pressed]} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
      <Ionicons name={icon} size={22} color={color.ink} />
    </Pressable>
  );
}

/** A wide card with a picture that stands taller than it. On green the button is white. */
function Promo({ width, tone, kicker, title, button, onPress, art }: {
  width: number;
  tone: "brand" | "deep";
  kicker: string;
  title: string;
  button: string;
  onPress: () => void;
  art: React.ReactNode;
}) {
  return (
    <PressScale
      style={[styles.promo, { width, backgroundColor: tone === "brand" ? color.brand : color.deep }]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${title.replace(/\n/g, " ")} ${button}`}
    >
      <View style={styles.promoArt}>{art}</View>
      <Text style={styles.promoKicker} maxFontSizeMultiplier={1.2}>{kicker}</Text>
      <Text style={styles.promoTitle} maxFontSizeMultiplier={1.1}>{title}</Text>
      <View style={styles.promoButton}><Text style={styles.promoButtonText} maxFontSizeMultiplier={1.2}>{button}</Text></View>
    </PressScale>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: color.deep },
  content: { flexGrow: 1 },
  header: { flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: space.xl, paddingTop: 2 },
  mark: { marginLeft: -6, marginRight: -4 },
  hello: { ...headline, fontSize: 21, lineHeight: 26, letterSpacing: -0.5, color: color.canvas },
  areaRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  area: { fontSize: 13.5, lineHeight: 18, color: color.canvas, flexShrink: 1 },
  round: {
    width: 46, height: 46, borderRadius: radius.pill, backgroundColor: color.canvas, alignItems: "center", justifyContent: "center",
  },
  pressed: { transform: [{ scale: 0.94 }] },
  where: { flexDirection: "row", gap: space.md, paddingHorizontal: space.xl, paddingTop: space.lg },
  whereTo: {
    height: 58, borderRadius: radius.pill, backgroundColor: color.canvas, flexDirection: "row", alignItems: "center",
    gap: space.md, paddingHorizontal: space.xl, ...shadow.card,
  },
  whereToText: { fontSize: 18, fontWeight: "700", color: color.ink },
  here: { width: 58, height: 58, alignItems: "center", justifyContent: "center" },
  hereHalo: { position: "absolute", top: -5, left: -5, right: -5, bottom: -5, borderRadius: radius.pill, backgroundColor: color.live, opacity: 0.24 },
  hereDot: { width: 58, height: 58, borderRadius: radius.pill, backgroundColor: color.live, alignItems: "center", justifyContent: "center" },
  belowCurve: { paddingTop: 26 },
  notice: { marginHorizontal: space.xl, marginTop: space.xxl },
  liveCard: { flexDirection: "row", alignItems: "center", gap: space.md, marginHorizontal: space.xl, marginTop: space.xxl },
  liveTitle: { fontSize: 16, fontWeight: "700", color: color.onInk },
  liveSub: { fontSize: 13, color: color.onInkMuted, marginTop: 2 },
  banners: { paddingHorizontal: space.xl, paddingTop: 30, gap: BANNER_GAP },
  promo: { height: 188, borderRadius: 30, paddingLeft: space.xl, paddingTop: space.xl },
  promoArt: { position: "absolute", right: 0, bottom: 0 },
  promoKicker: { fontSize: 14.5, lineHeight: 19, fontWeight: "600", color: color.canvas },
  promoTitle: { ...headline, fontSize: 25, lineHeight: 26, letterSpacing: -0.8, color: color.canvas, marginTop: 3 },
  promoButton: {
    marginTop: space.md, height: size.touch, borderRadius: radius.pill, paddingHorizontal: 18, backgroundColor: color.canvas,
    alignSelf: "flex-start", justifyContent: "center",
  },
  promoButtonText: { fontSize: 15, fontWeight: "700", color: color.ink },
  dots: { flexDirection: "row", gap: 6, justifyContent: "center", marginTop: 14 },
  dot: { width: 16, height: 7, borderRadius: 4, backgroundColor: color.lineStrong },
  dotOn: { width: 34, backgroundColor: color.brand },
  tiles: { gap: 10, paddingHorizontal: space.xl, paddingTop: 14 },
  tile: { width: 92 },
  // Tinted, not white: a white pouch or a cream car would fade into white.
  tileBox: { height: 78, borderRadius: radius.xl, backgroundColor: color.brandSoft, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  tileLabel: { fontSize: 13.5, lineHeight: 18, fontWeight: "700", color: color.ink, textAlign: "center", marginTop: 6 },
  section: { marginTop: space.xl },
  heading: { ...headline, fontSize: 21, lineHeight: 27, letterSpacing: -0.5 },
  storeRow: { flexDirection: "row", gap: space.md, paddingHorizontal: space.xl },
  store: { width: 200 },
  emptyText: { ...type.body, color: color.muted, paddingHorizontal: space.xl },
});
