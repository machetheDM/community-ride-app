import React, { useCallback, useState } from "react";
import { FlatList, Image, Pressable, RefreshControl, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect, useRouter } from "expo-router";
import { PageGround } from "@/components/brand/PageGround";
import { useAuth } from "@/context/AuthContext";
import { API_URL } from "@/constants/api";
import { api, sastDateTime } from "@/lib/request";
import { TRIP_STATUS, type MyTrip } from "@/lib/trips";
import { color, radius, space, type, rands, shadow } from "@/constants/theme";
import { useTabBarSpace } from "@/components/TabBar";
import { headline } from "@/constants/fonts";
import { EmptyPicture } from "@/components/Picture";
import { Badge, EmptyState, ErrorState, PageTitle, Rise, SectionHeader, Skeleton } from "@/components/ui";

/** An upcoming event (GET /api/events). */
interface PublicEvent {
  id: string;
  slug: string;
  title: string;
  startsAt: string;
  ticketInfo: string | null;
  hasPoster: boolean;
  venue: { name: string; area: string | null };
}

/**
 * Events near you, and the group trips you have asked for (docs/PLAN.md Phase
 * 3). The list is public; your own trips need you signed in, which this app
 * always is. Until the first answer arrives the list shows placeholders, never
 * "no events": an empty list that is only still loading told people there was nothing on.
 */
export default function EventsScreen() {
  const router = useRouter();
  const bottom = useTabBarSpace();
  const { token } = useAuth();
  const [events, setEvents] = useState<PublicEvent[]>([]);
  const [trips, setTrips] = useState<MyTrip[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [ev, mine] = await Promise.all([api<PublicEvent[]>(null, "/api/events"), api<MyTrip[]>(token, "/api/trip-requests")]);
    if (ev.ok && ev.data) setEvents(ev.data);
    if (mine.ok && mine.data) setTrips(mine.data.filter((t) => !["COMPLETED", "CANCELLED", "DECLINED", "NO_SHOW"].includes(t.status)));
    setError(ev.ok ? null : ev.error);
    setLoaded(true);
  }, [token]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <PageGround scene="gather" />
      <FlatList
        data={loaded ? events : []}
        keyExtractor={(e) => e.id}
        contentContainerStyle={{ paddingBottom: bottom }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={color.ink} />}
        ListHeaderComponent={
          <View>
            <PageTitle title="Events" subtitle="Say what you can pay for a seat. Operators going your way take the trip." titleStyle={headline} />
            {trips.length > 0 && (
              <>
                <SectionHeader title="Your trips" style={styles.sectionTight} />
                <View style={styles.cards}>
                  {trips.map((t) => {
                    const s = TRIP_STATUS[t.status] ?? { label: t.status, tone: "neutral" as const };
                    return (
                      <Pressable
                        key={t.id}
                        style={({ pressed }) => [styles.tripCard, pressed && styles.pressed]}
                        onPress={() => router.push({ pathname: "/trip/[id]", params: { id: t.id } } as never)}
                        accessibilityRole="button"
                        accessibilityLabel={`${t.direction === "TO_EVENT" ? "To" : "Back from"} ${t.event.title}. ${s.label}`}
                      >
                        <View style={{ flex: 1, gap: space.xs }}>
                          <Badge label={s.label} tone={s.tone} />
                          <Text style={type.bodyStrong}>
                            {t.direction === "TO_EVENT" ? "To" : "Back from"} {t.event.title}
                          </Text>
                          <Text style={type.caption}>
                            {t.pickupPoint.name} · {t.seats} seat{t.seats === 1 ? "" : "s"} · {rands(t.pricePerSeat)} each
                          </Text>
                        </View>
                        <Ionicons name="chevron-forward" size={18} color={color.subtle} />
                      </Pressable>
                    );
                  })}
                </View>
              </>
            )}
            <SectionHeader title="Coming up" style={styles.sectionTight} />
            {!loaded ? (
              <View style={styles.cards} accessibilityLabel="Loading events" accessibilityRole="progressbar">
                {[0, 1].map((i) => (
                  <View key={i} style={styles.eventCard}>
                    <Skeleton width={76} height={100} rounded={radius.md} />
                    <View style={{ flex: 1, gap: space.sm }}>
                      <Skeleton width="70%" height={16} />
                      <Skeleton width="45%" height={13} />
                      <Skeleton width="60%" height={13} />
                    </View>
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          !loaded ? undefined : error ? (
            <ErrorState message={error} onRetry={refresh} compact />
          ) : (
            <EmptyState
              icon="calendar-outline"
              art={<EmptyPicture name="stage" />}
              title="No events listed yet"
              body="When a venue near you publishes an event, it shows here and you can ask for a seat."
              compact
            />
          )
        }
        renderItem={({ item, index }) => (
          <Rise index={Math.min(index, 6)}>
          <Pressable
            style={({ pressed }) => [styles.eventCard, styles.cardsItem, pressed && styles.pressed]}
            onPress={() => router.push({ pathname: "/event/[slug]", params: { slug: item.slug } } as never)}
            accessibilityRole="button"
            accessibilityLabel={`${item.title}, ${sastDateTime(item.startsAt)}, ${item.venue.name}`}
          >
            {item.hasPoster ? (
              <Image source={{ uri: `${API_URL}/api/events/${item.slug}/poster` }} style={styles.poster} resizeMode="cover" accessibilityIgnoresInvertColors />
            ) : (
              <View style={[styles.poster, styles.posterEmpty]}>
                <Ionicons name="calendar" size={28} color={color.subtle} />
              </View>
            )}
            <View style={{ flex: 1, gap: space.xs }}>
              <Text style={styles.when}>{sastDateTime(item.startsAt)}</Text>
              <Text style={type.heading} numberOfLines={2}>{item.title}</Text>
              <View style={styles.venueRow}>
                <Ionicons name="location-outline" size={14} color={color.muted} />
                <Text style={[type.caption, { flex: 1 }]} numberOfLines={1}>
                  {item.venue.name}
                  {item.venue.area ? `, ${item.venue.area}` : ""}
                </Text>
              </View>
              {item.ticketInfo ? <Text style={type.caption} numberOfLines={1}>{item.ticketInfo}</Text> : null}
            </View>
            <Ionicons name="chevron-forward" size={18} color={color.subtle} />
          </Pressable>
          </Rise>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: color.surface },
  sectionTight: { marginTop: space.xl },
  cards: { paddingHorizontal: space.xl, gap: space.md },
  cardsItem: { marginHorizontal: space.xl, marginBottom: space.md },
  tripCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    backgroundColor: color.canvas,
    borderRadius: radius.xl,
    padding: space.lg,
    ...shadow.card,
  },
  eventCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.lg,
    backgroundColor: color.canvas,
    borderRadius: radius.xl,
    padding: space.md, ...shadow.card,
  },
  pressed: { opacity: 0.9, transform: [{ scale: 0.99 }] },
  poster: { width: 76, height: 100, borderRadius: radius.md, backgroundColor: color.sunken },
  posterEmpty: { alignItems: "center", justifyContent: "center" },
  when: { ...type.label, color: color.brand },
  venueRow: { flexDirection: "row", alignItems: "center", gap: 4 },
});
