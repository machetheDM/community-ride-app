import React, { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, Alert, KeyboardAvoidingView, Platform } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { AddressAutocomplete, RouteMap } from "@ride/maps-service/native";
import type { Address } from "@ride/maps-service/client";
import { useAuth } from "@/context/AuthContext";
import { useMapsClient } from "@/hooks/useMapsClient";
import { API_URL } from "@/constants/api";
import { authFetch } from "@/lib/session";
import { color, radius, space, type, rands } from "@/constants/theme";
import { Banner, BottomBar, Button, FadeIn, OptionRow, ScreenHeader } from "@/components/ui";

const VEHICLES = [
  { type: "SEDAN",   label: "Sedan",   icon: "car-outline",       seats: 4, hint: "Everyday rides" },
  { type: "MINIVAN", label: "Minivan", icon: "bus-outline",       seats: 8, hint: "Family or a group" },
  { type: "BAKKIE",  label: "Bakkie",  icon: "car-sport-outline", seats: 2, hint: "Room for a load" },
  { type: "SCOOTER", label: "Scooter", icon: "bicycle-outline",   seats: 1, hint: "Quick and cheap" },
  { type: "BICYCLE", label: "Bicycle", icon: "bicycle-outline",   seats: 1, hint: "Short hops" },
];

/*
 * Cash to the driver only. Card needs a licensed payment provider that splits the payout,
 * which is not chosen yet (AGENTS.md non-negotiable 2: we never hold customers' money). So
 * the screen states it once instead of offering a choice of one.
 */

interface FareQuote {
  vehicleType: string;
  total: number;
  baseFare: number;
  distanceFare: number;
  timeFare: number;
  minimumApplied: boolean;
}

interface QuoteResponse {
  distanceKm: number;
  durationMinutes: number;
  quotes: FareQuote[];
}

export default function BookRideScreen() {
  const router = useRouter();
  const { token } = useAuth();
  const mapsClient = useMapsClient();

  const [pickupText, setPickupText] = useState("");
  const [dropoffText, setDropoffText] = useState("");
  const [pickup, setPickup] = useState<Address | null>(null);
  const [dropoff, setDropoff] = useState<Address | null>(null);

  const [quote, setQuote] = useState<QuoteResponse | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [routePolyline, setRoutePolyline] = useState<string | null>(null);

  const [selectedVehicle, setSelectedVehicle] = useState(0);
    const [loading, setLoading] = useState(false);

  const quoteAbort = useRef<AbortController | null>(null);

  const vehicle = VEHICLES[selectedVehicle];
  const selectedQuote = quote?.quotes.find((q) => q.vehicleType === vehicle.type) ?? null;

  /**
   * Prices the trip once both endpoints have coordinates.
   *
   * One call covers every vehicle type, so switching between Sedan and Minivan is
   * instant and costs no additional Maps quota — same road, different rate card.
   * The old screen computed this on-device from a hardcoded 5 km, so the number the
   * customer saw had no relationship to the trip they were booking.
   */
  const fetchQuote = useCallback(
    async (from: Address, to: Address) => {
      quoteAbort.current?.abort();
      const controller = new AbortController();
      quoteAbort.current = controller;

      setQuoting(true);
      setQuoteError(null);

      try {
        const [quoteRes, route] = await Promise.all([
          authFetch(`${API_URL}/api/rides/quote`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              origin: { lat: from.lat, lng: from.lng },
              destination: { lat: to.lat, lng: to.lng },
            }),
            signal: controller.signal,
          }).then((r) => r.json()),
          // Geometry for the preview map. Failure here is cosmetic — the map falls
          // back to a straight line — so it must not fail the quote.
          mapsClient
            .route({ lat: from.lat, lng: from.lng }, { lat: to.lat, lng: to.lng }, controller.signal)
            .catch(() => null),
        ]);

        if (controller.signal.aborted) return;

        if (!quoteRes?.success) throw new Error(quoteRes?.error ?? "Could not price this trip");

        setQuote(quoteRes.data as QuoteResponse);
        setRoutePolyline(route?.polyline ?? null);
      } catch (e: unknown) {
        if (controller.signal.aborted) return;
        setQuote(null);
        setQuoteError(e instanceof Error ? e.message : "Could not price this trip");
      } finally {
        if (!controller.signal.aborted) setQuoting(false);
      }
    },
    [token, mapsClient]
  );

  useEffect(() => {
    if (pickup && dropoff) fetchQuote(pickup, dropoff);
  }, [pickup, dropoff, fetchQuote]);

  useEffect(() => () => quoteAbort.current?.abort(), []);

  const requestRide = async () => {
    if (!pickup) { Alert.alert("Choose a pickup address"); return; }
    if (!dropoff) { Alert.alert("Choose a dropoff address"); return; }
    if (!token) { Alert.alert("Please sign in first"); return; }

    setLoading(true);
    try {
      // No fareEstimate in this payload — the server prices the ride from the
      // routed distance and PricingConfig. A client-supplied price is a
      // client-controlled price.
      const res = await authFetch(`${API_URL}/api/rides`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          pickupAddress: pickup.formatted || pickupText.trim(),
          pickupLat: pickup.lat,
          pickupLng: pickup.lng,
          dropoffAddress: dropoff.formatted || dropoffText.trim(),
          dropoffLat: dropoff.lat,
          dropoffLng: dropoff.lng,
          vehicleType: vehicle.type,
          paymentMethod: "CASH",
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error ?? "Failed");

      router.replace({ pathname: "/ride/[id]", params: { id: json.data.id } });
    } catch (e: unknown) {
      Alert.alert("Could not request ride", e instanceof Error ? e.message : "Please try again");
    } finally {
      setLoading(false);
    }
  };

  const canRequest = Boolean(pickup && dropoff && selectedQuote && !quoting && !loading);

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScreenHeader title="Book a ride" onBack={() => router.back()} />

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: 160 }}
          keyboardShouldPersistTaps="handled"
        >
          {/* Where from and where to: the two fields joined by a line, as on a route. */}
          {/* Above what follows, so the suggestions list can hang over it. */}
          <View style={[styles.routeCard, { zIndex: 40 }]}>
            <View style={styles.rail} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <View style={styles.railFrom} />
              <View style={styles.railLine} />
              <View style={styles.railTo} />
            </View>
            <View style={{ flex: 1, zIndex: 40 }}>
              <View style={[styles.routeRow, { zIndex: 30 }]}>
                <AddressAutocomplete
                  testID="pickup-input"
                  client={mapsClient}
                  placeholder="Pickup: where are you?"
                  value={pickupText}
                  onChangeText={(t) => { setPickupText(t); setPickup(null); }}
                  onSelect={(addr) => { setPickup(addr); setPickupText(addr.formatted); }}
                />
              </View>
              <View style={styles.routeDivider} />
              <View style={[styles.routeRow, { zIndex: 20 }]}>
                <AddressAutocomplete
                  testID="dropoff-input"
                  client={mapsClient}
                  placeholder="Drop-off: where to?"
                  value={dropoffText}
                  onChangeText={(t) => { setDropoffText(t); setDropoff(null); }}
                  onSelect={(addr) => { setDropoff(addr); setDropoffText(addr.formatted); }}
                  bias={pickup ? { center: { lat: pickup.lat, lng: pickup.lng }, radiusMeters: 30000 } : undefined}
                />
              </View>
            </View>
          </View>

          {pickup && dropoff ? (
            <FadeIn>
              <RouteMap
                style={styles.map}
                pickup={{ lat: pickup.lat, lng: pickup.lng }}
                dropoff={{ lat: dropoff.lat, lng: dropoff.lng }}
                polyline={routePolyline}
              />
            </FadeIn>
          ) : (
            <View style={styles.hint}>
              <Ionicons name="navigate-circle-outline" size={22} color={color.muted} />
              <Text style={styles.hintText}>Choose a pickup and a drop-off to see the price of each ride.</Text>
            </View>
          )}

          {quoteError ? (
            <View style={styles.block}>
              <Banner tone="danger" title="Could not price this trip" body={quoteError} />
              {pickup && dropoff ? (
                <Button
                  title="Try again"
                  variant="outline"
                  size="md"
                  icon="refresh"
                  onPress={() => fetchQuote(pickup, dropoff)}
                  style={{ marginTop: space.md }}
                />
              ) : null}
            </View>
          ) : null}

          {quote && !quoting ? (
            <Text style={styles.tripMeta} accessibilityLiveRegion="polite">
              {quote.distanceKm.toFixed(1)} km · about {quote.durationMinutes} min
            </Text>
          ) : null}

          <Text style={styles.sectionLabel} accessibilityRole="header">Choose a ride</Text>
          <View style={styles.vehicleList} accessibilityRole="radiogroup">
            {VEHICLES.map((v, idx) => {
              const q = quote?.quotes.find((x) => x.vehicleType === v.type);
              return (
                <OptionRow
                  key={v.type}
                  testID={`vehicle-${v.type}`}
                  icon={v.icon as never}
                  title={v.label}
                  subtitle={`${v.seats} seat${v.seats > 1 ? "s" : ""} · ${v.hint}`}
                  /* Only a real quote shows a price: a made-up fare is worse than none. */
                  value={quoting ? undefined : q ? rands(q.total) : undefined}
                  selected={selectedVehicle === idx}
                  onPress={() => setSelectedVehicle(idx)}
                />
              );
            })}
          </View>

          {quoting ? (
            <View style={[styles.block, styles.quoting]} accessibilityLabel="Pricing your trip" accessibilityRole="progressbar">
              <ActivityIndicator color={color.ink} />
              <Text style={styles.hintText}>Pricing your trip…</Text>
            </View>
          ) : selectedQuote ? (
            <View style={styles.breakdown}>
              <Text style={type.caption}>
                {vehicle.label}: base {rands(selectedQuote.baseFare)} · distance {rands(selectedQuote.distanceFare)} · time {rands(selectedQuote.timeFare)}
                {selectedQuote.minimumApplied ? " · minimum fare for a short trip" : ""}
              </Text>
            </View>
          ) : null}

          <View style={styles.cashRow}>
            <View style={styles.cashIcon}>
              <Ionicons name="cash-outline" size={20} color={color.brand} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={type.bodyStrong}>Cash</Text>
              <Text style={type.caption}>You pay the driver at the end of the trip.</Text>
            </View>
          </View>
        </ScrollView>

        <BottomBar>
          <Button
            testID="request-ride"
            title={`Request ${vehicle.label}`}
            trailing={selectedQuote && !quoting ? rands(selectedQuote.total) : undefined}
            onPress={requestRide}
            disabled={!canRequest}
            loading={loading}
            accessibilityHint={canRequest ? undefined : "Choose a pickup and a drop-off first"}
          />
        </BottomBar>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: color.canvas },
  routeCard: {
    flexDirection: "row",
    margin: space.xl,
    marginBottom: space.md,
    paddingLeft: space.lg,
    backgroundColor: color.surface,
    borderRadius: radius.lg,
  },
  rail: { width: 12, alignItems: "center", paddingVertical: 24 },
  railFrom: { width: 10, height: 10, borderRadius: 5, backgroundColor: color.ink },
  railLine: { flex: 1, width: 2, backgroundColor: color.lineStrong, marginVertical: 4 },
  railTo: { width: 10, height: 10, backgroundColor: color.ink },
  routeRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: space.md, minHeight: 56 },
  routeDivider: { height: 1, backgroundColor: color.line, marginLeft: space.md },
  map: { height: 180, marginHorizontal: space.xl, marginBottom: space.sm, borderRadius: radius.lg },
  hint: { flexDirection: "row", alignItems: "center", gap: space.sm, marginHorizontal: space.xl, marginBottom: space.sm },
  hintText: { ...type.body, color: color.muted, flex: 1 },
  block: { marginHorizontal: space.xl, marginTop: space.md },
  quoting: { flexDirection: "row", alignItems: "center", gap: space.md },
  tripMeta: { ...type.label, marginHorizontal: space.xl, marginTop: space.xs },
  sectionLabel: { ...type.heading, paddingHorizontal: space.xl, marginTop: space.xl, marginBottom: space.md },
  vehicleList: { paddingHorizontal: space.xl, gap: space.sm },
  breakdown: { marginHorizontal: space.xl, marginTop: space.md },
  cashRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    marginHorizontal: space.xl,
    marginTop: space.xl,
    padding: space.lg,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: color.line,
  },
  cashIcon: {
    width: 40, height: 40, borderRadius: radius.md, backgroundColor: color.brandSoft,
    alignItems: "center", justifyContent: "center",
  },
});
