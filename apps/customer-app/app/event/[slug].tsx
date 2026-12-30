import React, { useEffect, useMemo, useState } from "react";
import { Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { OnGround, PageGround } from "@/components/brand/PageGround";
import { useAuth } from "@/context/AuthContext";
import { API_URL } from "@/constants/api";
import { api, sastDateTime } from "@/lib/request";
import type { MyTrip } from "@/lib/trips";
import { color, radius, size, space, type, rands } from "@/constants/theme";
import { Banner, BottomBar, Button, EmptyState, Field, OptionRow, Skeleton } from "@/components/ui";

/** One published event and where trips to it leave from (GET /api/events/{slug}). */
interface EventDetail {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  startsAt: string;
  endsAt: string | null;
  ticketInfo: string | null;
  hasPoster: boolean;
  venue: { name: string; address: string; area: string | null };
  pickupPoints: {
    id: string;
    name: string;
    address: string;
    distanceKm: number;
    price: { floor: number; suggestedLow: number; suggestedHigh: number };
  }[];
}

const MAX_SEATS = 6;

/**
 * An event, and a request for seats on a group trip to it (docs/PLAN.md 3.4).
 *
 * The passenger picks a pickup point, a direction, seats and what they can pay
 * a seat. The floor and suggested range are shown as the server computes them,
 * and the server checks the offer again: this screen only saves a wasted tap.
 * No total or fee is sent.
 */
export default function EventScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const router = useRouter();
  const { token } = useAuth();
  const [event, setEvent] = useState<EventDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pointId, setPointId] = useState<string | null>(null);
  const [direction, setDirection] = useState<"TO_EVENT" | "FROM_EVENT">("TO_EVENT");
  const [seats, setSeats] = useState(1);
  const [price, setPrice] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      const res = await api<EventDetail>(null, `/api/events/${slug}`);
      if (res.ok && res.data) {
        setEvent(res.data);
        const first = res.data.pickupPoints[0];
        if (first) {
          setPointId(first.id);
          setPrice(String(first.price.suggestedLow));
        }
      } else {
        setLoadError(res.status === 404 ? "This event is no longer listed." : res.error);
      }
    })();
  }, [slug]);

  const point = useMemo(() => event?.pickupPoints.find((p) => p.id === pointId) ?? null, [event, pointId]);
  const offer = Number(price.replace(",", "."));
  const belowFloor = point !== null && Number.isFinite(offer) && offer > 0 && offer < point.price.floor;

  const choosePoint = (id: string) => {
    setPointId(id);
    const chosen = event?.pickupPoints.find((p) => p.id === id);
    if (chosen && (!offer || offer < chosen.price.floor)) setPrice(String(chosen.price.suggestedLow));
  };

  const send = async () => {
    if (!point || !Number.isFinite(offer) || offer <= 0) {
      setError("Choose a pickup point and say what you can pay a seat.");
      return;
    }
    setSending(true);
    setError(null);
    const res = await api<MyTrip>(token, `/api/events/${slug}/trip-requests`, {
      method: "POST",
      body: { pickupPointId: point.id, direction, seats, pricePerSeat: offer },
    });
    setSending(false);
    if (res.ok && res.data) {
      router.replace({ pathname: "/trip/[id]", params: { id: res.data.id } } as never);
    } else {
      setError(res.fields?.pricePerSeat?.[0] ?? res.error);
    }
  };

  if (loadError) {
    return (
      <View style={styles.container}>
        <PageGround scene="gather" />
        <EmptyState
          icon="calendar-clear-outline"
          title="This event is not available"
          body={loadError}
          action={{ title: "See other events", onPress: () => router.replace("/(tabs)/events" as never) }}
        />
      </View>
    );
  }
  if (!event) {
    return (
      <View style={[styles.container, styles.pad]} accessibilityLabel="Loading the event" accessibilityRole="progressbar">
        <PageGround scene="gather" />
        <Skeleton height={220} rounded={radius.lg} />
        <Skeleton width="70%" height={26} />
        <Skeleton width="40%" height={16} />
        <Skeleton height={180} rounded={radius.lg} />
      </View>
    );
  }

  const canAsk = Boolean(point) && Number.isFinite(offer) && offer > 0 && !belowFloor;

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: color.surface }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <OnGround scene="gather">
      <ScrollView style={styles.container} contentContainerStyle={[styles.pad, { paddingBottom: 160 }]} keyboardShouldPersistTaps="handled">
        {event.hasPoster ? (
          <Image
            source={{ uri: `${API_URL}/api/events/${event.slug}/poster` }}
            style={styles.poster}
            resizeMode="contain"
            accessibilityLabel={`Poster for ${event.title}`}
          />
        ) : null}

        <View style={{ gap: space.sm }}>
          <Text style={styles.when}>{sastDateTime(event.startsAt)}</Text>
          <Text style={type.display} accessibilityRole="header">{event.title}</Text>
          <View style={styles.factRow}>
            <Ionicons name="location-outline" size={18} color={color.muted} />
            <Text style={[type.body, { flex: 1 }]}>{event.venue.name} · {event.venue.address}</Text>
          </View>
          {event.ticketInfo ? (
            <View style={styles.factRow}>
              <Ionicons name="ticket-outline" size={18} color={color.muted} />
              <Text style={[type.body, { flex: 1 }]}>Tickets: {event.ticketInfo}</Text>
            </View>
          ) : null}
          {event.description ? <Text style={[type.body, { marginTop: space.sm }]}>{event.description}</Text> : null}
        </View>

        <View style={styles.offer}>
          <Text style={type.title} accessibilityRole="header">Get a seat on a group trip</Text>
          <Text style={[type.body, { color: color.muted }]}>
            Say what you can pay. An operator going your way takes the trip; you pay them on the day.
          </Text>

          {event.pickupPoints.length === 0 ? (
            <Banner tone="info" title="Pickup points are still being arranged" body="Come back closer to the day." />
          ) : (
            <>
              <Field label="Trip">
                <View style={styles.segment} accessibilityRole="radiogroup">
                  {(["TO_EVENT", "FROM_EVENT"] as const).map((d) => (
                    <Pressable
                      key={d}
                      onPress={() => setDirection(d)}
                      style={[styles.segmentItem, direction === d && styles.segmentOn]}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: direction === d }}
                    >
                      <Text style={[styles.segmentText, direction === d && styles.segmentTextOn]}>
                        {d === "TO_EVENT" ? "To the event" : "Back home"}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </Field>

              <Field label="Leaving from">
                <View style={{ gap: space.sm }} accessibilityRole="radiogroup">
                  {event.pickupPoints.map((p) => (
                    <OptionRow
                      key={p.id}
                      title={p.name}
                      subtitle={`${p.distanceKm} km away · from R${p.price.floor} a seat`}
                      selected={pointId === p.id}
                      onPress={() => choosePoint(p.id)}
                    />
                  ))}
                </View>
              </Field>

              <Field label="Seats">
                <View style={styles.stepper}>
                  <Pressable
                    style={[styles.stepBtn, seats <= 1 && { opacity: 0.35 }]}
                    onPress={() => setSeats((n) => Math.max(1, n - 1))}
                    disabled={seats <= 1}
                    accessibilityRole="button"
                    accessibilityLabel="One seat fewer"
                  >
                    <Ionicons name="remove" size={22} color={color.ink} />
                  </Pressable>
                  <Text style={styles.seats} accessibilityLiveRegion="polite">{seats} {seats === 1 ? "seat" : "seats"}</Text>
                  <Pressable
                    style={[styles.stepBtn, seats >= MAX_SEATS && { opacity: 0.35 }]}
                    onPress={() => setSeats((n) => Math.min(MAX_SEATS, n + 1))}
                    disabled={seats >= MAX_SEATS}
                    accessibilityRole="button"
                    accessibilityLabel="One seat more"
                  >
                    <Ionicons name="add" size={22} color={color.ink} />
                  </Pressable>
                </View>
              </Field>

              <Field
                label="What you can pay for a seat"
                error={belowFloor && point ? `The least a seat from here can go for is R${point.price.floor}.` : null}
                hint={point ? `Operators usually take R${point.price.suggestedLow} to R${point.price.suggestedHigh} a seat from here.` : undefined}
              >
                <View style={[styles.priceBox, belowFloor && { borderColor: color.danger }]}>
                  <Text style={styles.currency}>R</Text>
                  <TextInput
                    value={price}
                    onChangeText={setPrice}
                    keyboardType="decimal-pad"
                    style={styles.priceInput}
                    placeholder="60"
                    placeholderTextColor={color.subtle}
                    accessibilityLabel="What you can pay for a seat, in rand"
                  />
                  <Text style={[type.caption, { flexShrink: 0 }]} numberOfLines={1}>a seat</Text>
                </View>
                {point ? (
                  <View style={styles.quick}>
                    {[point.price.suggestedLow, point.price.suggestedHigh].map((v) => (
                      <Pressable
                        key={v}
                        style={[styles.quickChip, offer === v && styles.quickChipOn]}
                        onPress={() => setPrice(String(v))}
                        accessibilityRole="button"
                        accessibilityLabel={`Offer R${v} a seat`}
                      >
                        <Text style={[styles.quickText, offer === v && { color: color.onInk }]}>R{v}</Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
              </Field>

              {error ? <Banner tone="danger" title="Could not send your request" body={error} /> : null}
            </>
          )}
        </View>
      </ScrollView>
      </OnGround>

      {event.pickupPoints.length > 0 ? (
        <BottomBar note="Nothing is charged now. When an operator takes the trip you see their vehicle, and get a code to show when you board.">
          <Button
            title={`Ask for ${seats === 1 ? "a seat" : `${seats} seats`}`}
            trailing={canAsk ? `${rands(offer * seats)} total` : undefined}
            onPress={send}
            loading={sending}
            disabled={!canAsk}
          />
        </BottomBar>
      ) : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  pad: { padding: space.xl, gap: space.lg },
  poster: { width: "100%", height: 300, borderRadius: radius.xl, backgroundColor: color.sunken },
  when: { ...type.label, color: color.brand, fontSize: 14 },
  factRow: { flexDirection: "row", alignItems: "flex-start", gap: space.sm },
  offer: { gap: space.lg, marginTop: space.md, paddingTop: space.xl, borderTopWidth: 1, borderTopColor: color.line },
  segment: { flexDirection: "row", backgroundColor: color.sunken, borderRadius: radius.pill, padding: space.xs, gap: space.xs },
  segmentItem: { flex: 1, height: size.touch, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  segmentOn: { backgroundColor: color.canvas, ...{ shadowColor: color.ink, shadowOpacity: 0.08, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 1 } },
  segmentText: { fontSize: 15, fontWeight: "600", color: color.muted },
  segmentTextOn: { color: color.ink, fontWeight: "700" },
  stepper: {
    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
    borderWidth: 1.5, borderColor: color.line, borderRadius: radius.pill, padding: space.xs, backgroundColor: color.canvas,
  },
  stepBtn: {
    width: size.touch, height: size.touch, borderRadius: radius.pill, backgroundColor: color.surface,
    alignItems: "center", justifyContent: "center",
  },
  seats: { ...type.heading },
  priceBox: {
    flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: size.field,
    borderWidth: 1.5, borderColor: color.line, borderRadius: radius.md, paddingHorizontal: space.lg, backgroundColor: color.canvas,
  },
  currency: { fontSize: 20, fontWeight: "800", color: color.ink },
  priceInput: { flex: 1, fontSize: 22, fontWeight: "700", color: color.ink, paddingVertical: space.sm },
  quick: { flexDirection: "row", gap: space.sm },
  quickChip: {
    paddingHorizontal: space.lg, height: 40, borderRadius: radius.pill, justifyContent: "center",
    backgroundColor: color.canvas,
  },
  quickChipOn: { backgroundColor: color.ink },
  quickText: { fontSize: 14, fontWeight: "700", color: color.ink },
});
