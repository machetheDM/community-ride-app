import React, { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, KeyboardAvoidingView, Platform, Switch } from "react-native";
import * as Location from "expo-location";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { AddressAutocomplete, RouteMap } from "@ride/maps-service/native";
import type { Address } from "@ride/maps-service/client";
import { useAuth } from "@/context/AuthContext";
import { useMapsClient } from "@/hooks/useMapsClient";
import { API_URL } from "@/constants/api";
import { authFetch } from "@/lib/session";
import { color, radius, space, type, rands, shadow } from "@/constants/theme";
import { Banner, BottomBar, Button, FadeIn, IconButton, OptionRow, ScreenHeader, TextField, Alert, Rise, StepSwap } from "@/components/ui";

/* Seats are the server's (each quote's maxPassengers), shown once a quote arrives. */
const VEHICLES = [
  { type: "SEDAN",   label: "Sedan",   icon: "car-outline",       hint: "Everyday rides" },
  { type: "MINIVAN", label: "Minivan", icon: "bus-outline",       hint: "Family or a group" },
  { type: "BAKKIE",  label: "Bakkie",  icon: "car-sport-outline", hint: "Room for a load" },
  { type: "SCOOTER", label: "Scooter", icon: "bicycle-outline",   hint: "Quick and cheap" },
  { type: "BICYCLE", label: "Bicycle", icon: "bicycle-outline",   hint: "Short hops" },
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
  /** The one-person fare; each person pays it (R1). */
  perPerson: number;
  /** The most people this type carries. */
  maxPassengers: number;
  /** The price for each count this type carries, so the people counter needs no new quote. */
  byPassengers: { passengers: number; total: number; withGroupDiscount: number | null }[];
}

interface QuoteResponse {
  distanceKm: number;
  durationMinutes: number;
  /** The discount a driver may give a ride for two or more, in percent (the server's setting). */
  groupDiscountPercent: number;
  quotes: FareQuote[];
}

/** Where the pickup came from: typed and chosen, or the phone's position (R2). */
type PickupSource = "search" | "gps";

/** The destination in the route's params, when all three parts are there and the point is a number. */
function sentDestination(p: { dropoffAddress?: string; dropoffLat?: string; dropoffLng?: string }): Address | null {
  const lat = Number(p.dropoffLat);
  const lng = Number(p.dropoffLng);
  if (!p.dropoffAddress || !p.dropoffLat || !p.dropoffLng || !Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng, formatted: p.dropoffAddress };
}

export default function BookRideScreen() {
  const router = useRouter();
  const { token } = useAuth();
  // A destination sent by another screen, such as R5's "Ride to work" card: filled in, still editable.
  const params = useLocalSearchParams<{ dropoffAddress?: string; dropoffLat?: string; dropoffLng?: string }>();
  const mapsClient = useMapsClient();

  const [pickupText, setPickupText] = useState("");
  const [dropoffText, setDropoffText] = useState(() => params.dropoffAddress ?? "");
  const [pickup, setPickup] = useState<Address | null>(null);
  const [dropoff, setDropoff] = useState<Address | null>(() => sentDestination(params));

  const [quote, setQuote] = useState<QuoteResponse | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [routePolyline, setRoutePolyline] = useState<string | null>(null);

  const [selectedVehicle, setSelectedVehicle] = useState(0);
  const [loading, setLoading] = useState(false);

  // R1: travelling with others. Off by default; the panel opens when it is on.
  const [group, setGroup] = useState(false);
  const [people, setPeople] = useState(2);

  // R2: the pickup from the phone's position, and a note when the point has no name.
  const [pickupSource, setPickupSource] = useState<PickupSource>("search");
  const [pickupNamed, setPickupNamed] = useState(true);
  const [pickupNote, setPickupNote] = useState("");
  const [locating, setLocating] = useState(false);

  const quoteAbort = useRef<AbortController | null>(null);

  const vehicle = VEHICLES[selectedVehicle];
  const passengers = group ? people : 1;
  const selectedQuote = quote?.quotes.find((q) => q.vehicleType === vehicle.type) ?? null;
  const selectedPrice = selectedQuote?.byPassengers.find((p) => p.passengers === passengers) ?? null;
  const seatsInVehicle = selectedQuote?.maxPassengers ?? null;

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

  // A smaller vehicle chosen after the count: bring the count down to its seats.
  useEffect(() => {
    if (group && seatsInVehicle !== null && seatsInVehicle >= 2 && people > seatsInVehicle) setPeople(seatsInVehicle);
  }, [group, seatsInVehicle, people]);

  /** Names a point after the nearest place; with no name, keeps the point (the server never refuses one). */
  const nameAndSetPickup = useCallback(
    async (point: { lat: number; lng: number }) => {
      setPickupSource("gps");
      // The point is the pickup at once; the name follows when the server answers.
      setPickup({ ...point, formatted: pickupText || "Your location" });
      try {
        const named = await mapsClient.reverseGeocode(point);
        setPickup({ lat: named.lat, lng: named.lng, formatted: named.formatted });
        setPickupText(named.formatted);
        setPickupNamed(named.named);
      } catch {
        // Maps unreachable or over the limit: still a pickup, as the point itself.
        const label = `Pinned point ${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}`;
        setPickup({ ...point, formatted: label });
        setPickupText(label);
        setPickupNamed(false);
      }
    },
    [mapsClient, pickupText]
  );

  const useCurrentLocation = async () => {
    setLocating(true);
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== "granted") {
        Alert.alert("Location is off", "Allow Community Ride to use your location, or type the pickup instead.");
        return;
      }
      const here = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      await nameAndSetPickup({ lat: here.coords.latitude, lng: here.coords.longitude });
    } catch {
      Alert.alert("Could not find you", "Try again in the open, or type the pickup instead.");
    } finally {
      setLocating(false);
    }
  };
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
          // A count, never a price: the server multiplies its own fare (R1).
          passengers,
          ...(pickupSource === "gps" && pickupNote.trim() ? { pickupNote: pickupNote.trim() } : {}),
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

  const fits = seatsInVehicle === null || passengers <= seatsInVehicle;
  const canRequest = Boolean(pickup && dropoff && selectedPrice && fits && !quoting && !loading && !locating);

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
                  placeholder={locating ? "Finding you…" : "Pickup: where are you?"}
                  value={pickupText}
                  onChangeText={(t) => { setPickupText(t); setPickup(null); setPickupSource("search"); setPickupNamed(true); }}
                  onSelect={(addr) => { setPickup(addr); setPickupText(addr.formatted); setPickupSource("search"); setPickupNamed(true); }}
                  topAction={{
                    label: "Use my current location",
                    hint: "For streets with no name: you can move the pin after",
                    onPress: useCurrentLocation,
                    testID: "use-current-location",
                  }}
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

          {pickupSource === "gps" && pickup ? (
            <View style={[styles.block, { marginBottom: space.md }]}>
              {!pickupNamed ? (
                <Banner
                  tone="info"
                  title="No street name here"
                  body="We keep the exact point. Add a note so your driver finds you, and move the pin if it is not quite right."
                />
              ) : null}
              <TextField
                testID="pickup-note"
                label="Note for the driver"
                placeholder="Blue gate next to the spaza"
                value={pickupNote}
                onChangeText={setPickupNote}
                maxLength={140}
                containerStyle={{ marginTop: space.md }}
              />
            </View>
          ) : null}

          {pickup && (dropoff || pickupSource === "gps") ? (
            <Rise>
              <RouteMap
                style={styles.map}
                pickup={{ lat: pickup.lat, lng: pickup.lng }}
                dropoff={dropoff ? { lat: dropoff.lat, lng: dropoff.lng } : null}
                polyline={dropoff ? routePolyline : null}
                // On a phone the pin can be dragged to where you stand (R2).
                onPickupMoved={pickupSource === "gps" ? (point) => void nameAndSetPickup(point) : undefined}
              />
            </Rise>
          ) : null}

          {pickup && dropoff ? null : (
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

          {/* R1: not travelling alone. Off by default; the panel opens when it is on. */}
          <Rise index={1} style={styles.groupCard}>
            <View style={styles.groupTop}>
              <View style={{ flex: 1 }}>
                <Text style={type.bodyStrong}>Not travelling alone?</Text>
                <Text style={type.caption}>Book for friends or family riding with you.</Text>
              </View>
              <Switch
                testID="group-switch"
                value={group}
                onValueChange={setGroup}
                trackColor={{ false: color.lineStrong, true: color.brand }}
                thumbColor={color.canvas}
                accessibilityLabel="Not travelling alone"
              />
            </View>
            {group ? (
              <FadeIn style={styles.groupPanel}>
                <View style={styles.counter}>
                  <Text style={[type.body, { flex: 1 }]}>People, you included</Text>
                  <IconButton
                    testID="people-minus"
                    icon="remove"
                    label="One fewer person"
                    onPress={() => setPeople((n) => Math.max(2, n - 1))}
                    disabled={people <= 2}
                  />
                  <Text style={styles.count} accessibilityLiveRegion="polite" testID="people-count">{people}</Text>
                  <IconButton
                    testID="people-plus"
                    icon="add"
                    label="One more person"
                    onPress={() => setPeople((n) => n + 1)}
                    disabled={seatsInVehicle !== null && people >= seatsInVehicle}
                  />
                </View>
                {seatsInVehicle !== null && seatsInVehicle < 2 ? (
                  <Text style={type.caption}>{`A ${vehicle.label.toLowerCase()} carries one person. Choose a car below.`}</Text>
                ) : selectedQuote && selectedPrice && quote ? (
                  <Text style={type.caption} testID="group-price">
                    {`Each person pays the fare: ${rands(selectedQuote.perPerson)} × ${people} = ${rands(selectedPrice.total)}. `}
                    {selectedPrice.withGroupDiscount !== null
                      ? `Your driver may give ${quote.groupDiscountPercent}% off, making it ${rands(selectedPrice.withGroupDiscount)}. You see the final amount as soon as a driver accepts.`
                      : ""}
                  </Text>
                ) : (
                  <Text style={type.caption}>Each person pays the fare, and your driver may give a group discount. Choose a pickup and a drop-off to see the price.</Text>
                )}
              </FadeIn>
            ) : null}
          </Rise>

          <Text style={styles.sectionLabel} accessibilityRole="header">Choose a ride</Text>
          {/* The list rises in again when real prices arrive, as the next step of the booking. */}
          <StepSwap step={quote && !quoting ? "priced" : "unpriced"}>
          <View style={styles.vehicleList} accessibilityRole="radiogroup">
            {VEHICLES.map((v, idx) => {
              const q = quote?.quotes.find((x) => x.vehicleType === v.type);
              const price = q?.byPassengers.find((p) => p.passengers === passengers);
              const seats = q ? `${q.maxPassengers} seat${q.maxPassengers > 1 ? "s" : ""} · ` : "";
              const tooSmall = q ? passengers > q.maxPassengers : false;
              return (
                <OptionRow
                  key={v.type}
                  testID={`vehicle-${v.type}`}
                  icon={v.icon as never}
                  title={v.label}
                  subtitle={tooSmall ? `Too small for ${passengers} people` : `${seats}${v.hint}`}
                  /* Only a real quote shows a price: a made-up fare is worse than none. */
                  value={quoting || tooSmall ? undefined : price ? rands(price.total) : undefined}
                  selected={selectedVehicle === idx}
                  disabled={tooSmall}
                  onPress={() => setSelectedVehicle(idx)}
                />
              );
            })}
          </View>
          </StepSwap>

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
                {passengers > 1 ? ` · per person, × ${passengers}` : ""}
              </Text>
            </View>
          ) : null}

          <Rise index={2} style={styles.cashRow}>
            <View style={styles.cashIcon}>
              <Ionicons name="cash-outline" size={20} color={color.brand} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={type.bodyStrong}>Cash</Text>
              <Text style={type.caption}>You pay the driver at the end of the trip.</Text>
            </View>
          </Rise>
        </ScrollView>

        <BottomBar>
          <Button
            testID="request-ride"
            title={passengers > 1 ? `Request ${vehicle.label} for ${passengers}` : `Request ${vehicle.label}`}
            trailing={selectedPrice && !quoting ? rands(selectedPrice.total) : undefined}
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
  container: { flex: 1, backgroundColor: color.surface },
  routeCard: {
    flexDirection: "row",
    margin: space.xl,
    marginBottom: space.md,
    paddingLeft: space.lg,
    backgroundColor: color.canvas,
    borderRadius: radius.xl,
    // Not clipped: the address suggestions hang below it.
    ...shadow.card,
  },
  rail: { width: 12, alignItems: "center", paddingVertical: 24 },
  railFrom: { width: 10, height: 10, borderRadius: 5, backgroundColor: color.ink },
  railLine: { flex: 1, width: 2, backgroundColor: color.lineStrong, marginVertical: 4 },
  railTo: { width: 10, height: 10, backgroundColor: color.ink },
  routeRow: { flexDirection: "row", alignItems: "center", paddingHorizontal: space.md, minHeight: 56 },
  routeDivider: { height: 1, backgroundColor: color.line, marginLeft: space.md },
  map: { height: 180, marginHorizontal: space.xl, marginBottom: space.sm, borderRadius: radius.xl },
  hint: { flexDirection: "row", alignItems: "center", gap: space.sm, marginHorizontal: space.xl, marginBottom: space.sm },
  hintText: { ...type.body, color: color.muted, flex: 1 },
  block: { marginHorizontal: space.xl, marginTop: space.md },
  quoting: { flexDirection: "row", alignItems: "center", gap: space.md },
  tripMeta: { ...type.label, marginHorizontal: space.xl, marginTop: space.xs },
  groupCard: {
    marginHorizontal: space.xl,
    marginTop: space.xl,
    padding: space.lg,
    borderRadius: radius.xl,
    backgroundColor: color.canvas,
    ...shadow.card,
  },
  groupTop: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 44 },
  groupPanel: { marginTop: space.md, gap: space.sm },
  counter: { flexDirection: "row", alignItems: "center", gap: space.md },
  count: { ...type.title, minWidth: 28, textAlign: "center" },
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
    borderRadius: radius.xl,
    backgroundColor: color.canvas,
    ...shadow.card,
  },
  cashIcon: {
    width: 40, height: 40, borderRadius: radius.md, backgroundColor: color.brandSoft,
    alignItems: "center", justifyContent: "center",
  },
});
