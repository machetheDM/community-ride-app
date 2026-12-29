import React, { useCallback, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { PageGround } from "@/components/brand/PageGround";
import { useAuth } from "@/context/AuthContext";
import { api, sastDateTime } from "@/lib/request";
import { PHARMACY_SERVICE, SHOPPER_SERVICE } from "@/constants/brand";
import { headline } from "@/constants/fonts";
import { color, radius, shadow, size, space, type } from "@/constants/theme";
import { EmptyPicture } from "@/components/Picture";
import { Badge, EmptyState, ErrorState, IconButton, PageTitle, PressScale, Rise, SkeletonList } from "@/components/ui";
import { ERRAND_STATUS, isOver, listSummary, type Errand } from "@/lib/errands";

/** The customer's shopper lists and pharmacy orders, newest first (R9, R10). What is over is muted, as on Orders. */
export default function ErrandsScreen() {
  const router = useRouter();
  const { token } = useAuth();
  const [errands, setErrands] = useState<Errand[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!token) return; // the saved sign-in is still being read; this runs again once it is
    const res = await api<Errand[]>(token, "/api/errands");
    if (!res.ok) return setFailed(res.error);
    setFailed(null);
    setErrands(res.data ?? []);
  }, [token]);
  // Read again on the way back from an errand: its state may have moved on.
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const groups = [
    { title: "Active", list: (errands ?? []).filter((e) => !isOver(e)) },
    { title: "Past errands", list: (errands ?? []).filter(isOver) },
  ].filter((g) => g.list.length > 0);

  return (
    <SafeAreaView style={styles.page} edges={["top"]}>
      <PageGround scene="shops" />
      <View style={styles.bar}><IconButton icon="arrow-back" label="Back" onPress={() => router.back()} variant="plain" /></View>
      <PageTitle title="Your errands" titleStyle={headline} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} tintColor={color.ink} />}
      >
        {failed ? (
          <ErrorState message={failed} onRetry={load} />
        ) : errands === null ? (
          <SkeletonList rows={3} />
        ) : errands.length === 0 ? (
          <EmptyState
            icon="basket-outline"
            art={<EmptyPicture name="shoppingList" />}
            title="No errands yet"
            body="Send a shopping list or a pharmacy order from the Stores tab, and follow it here to your door."
            action={{ title: "Go to Stores", onPress: () => router.replace("/(tabs)/stores" as never) }}
          />
        ) : (
          groups.map((g) => (
            <View key={g.title} style={{ gap: space.md }}>
              <Text style={[type.overline, styles.group]} accessibilityRole="header">{g.title}</Text>
              {g.list.map((e, i) => <ErrandCard key={e.id} errand={e} index={i} onPress={() => router.push(`/errand/${e.id}` as never)} />)}
            </View>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function ErrandCard({ errand, index, onPress }: { errand: Errand; index: number; onPress: () => void }) {
  const past = isOver(errand);
  const status = ERRAND_STATUS[errand.status];
  const name = errand.kind === "PHARMACY" ? PHARMACY_SERVICE : SHOPPER_SERVICE;
  const summary = listSummary(errand);
  return (
    <Rise index={Math.min(index, 6)}>
      <PressScale
        style={[styles.card, past && styles.cardPast]}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${past ? "Past errand, " : ""}${name}, ${status.label}, ${sastDateTime(errand.createdAt)}`}
      >
        <View style={styles.cardTop}>
          <View style={[styles.icon, past && { backgroundColor: color.sunken }]}>
            <Ionicons name={errand.kind === "PHARMACY" ? "medkit-outline" : "basket-outline"} size={20} color={past ? color.muted : color.brand} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[type.bodyStrong, past && { color: color.muted }]} numberOfLines={1}>{name}</Text>
            <Text style={type.caption}>{sastDateTime(errand.createdAt)}</Text>
          </View>
        </View>
        {summary ? <Text style={[type.caption, { color: past ? color.muted : color.ink2 }]} numberOfLines={1}>{summary}</Text> : null}
        <View style={styles.cardFoot}>
          <Badge label={status.label} tone={past ? "neutral" : status.tone} dot />
          <Ionicons name="chevron-forward" size={18} color={color.subtle} />
        </View>
      </PressScale>
    </Rise>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.surface },
  bar: { height: 48, paddingHorizontal: space.sm, justifyContent: "center" },
  content: { flexGrow: 1, gap: space.xl, paddingBottom: space.xxxl },
  group: { marginHorizontal: space.xl },
  card: { marginHorizontal: space.xl, backgroundColor: color.canvas, borderRadius: radius.xl, padding: space.lg, gap: space.sm, ...shadow.card },
  // Flat with a hairline, like a past order (the owner, 21 December 2026).
  cardPast: { backgroundColor: color.surface, shadowOpacity: 0, elevation: 0, borderWidth: 1, borderColor: color.lineStrong },
  cardTop: { flexDirection: "row", alignItems: "center", gap: space.md },
  icon: { width: size.avatar, height: size.avatar, borderRadius: radius.md, backgroundColor: color.brandSoft, alignItems: "center", justifyContent: "center" },
  cardFoot: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
});
