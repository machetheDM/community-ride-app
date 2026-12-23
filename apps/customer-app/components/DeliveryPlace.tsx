import React, { useEffect, useState } from "react";
import { KeyboardAvoidingView, Modal, Platform, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { AddressAutocomplete, PinMap } from "@ride/maps-service/native";
import type { LatLng } from "@ride/maps-service/client";
import { Button, Field, FrostPanel, IconButton, PressScale, TextField } from "@/components/ui";
import { color, radius, size, space, type } from "@/constants/theme";
import { useMapsClient } from "@/hooks/useMapsClient";
import type { DeliveryPlace as Place } from "@/hooks/useDeliveryPlace";
import { ROUGH_METRES } from "@/lib/place";

/** Johannesburg: only until there is anything nearer to open the map on. */
const FALLBACK: LatLng = { lat: -26.2041, lng: 28.0473 };

/**
 * Where a rider brings it (the owner's request, 22 December 2026): the phone's own position, or a
 * place searched by name, then the exact spot pointed to on a map that zooms to the gate. The
 * rider navigates to the point; the words and the landmark help at the door.
 */
export function DeliveryPlace({ place, near, noteHint }: {
  place: Place;
  /** The store or complex: where the search looks first and the map opens. */
  near?: LatLng | null;
  noteHint?: string;
}) {
  const maps = useMapsClient();
  const [mapOpen, setMapOpen] = useState(false);
  const { point } = place;
  const rough = place.accuracy !== null && place.accuracy > ROUGH_METRES;

  return (
    <View style={{ gap: space.md }}>
      <Field label="Address or place" style={{ zIndex: 30 }}>
        <View style={styles.box}>
          <Ionicons name="location-outline" size={18} color={color.muted} />
          <AddressAutocomplete
            testID="delivery-address-input"
            client={maps}
            placeholder={place.locating ? "Finding you…" : "Search a street, shop or school"}
            value={place.text}
            onChangeText={place.type}
            // A place by name is only near enough: the map opens on it for the exact spot.
            onSelect={(address) => { place.pick(address); setMapOpen(true); }}
            clearLabel="Clear the delivery place"
            settled={point !== null}
            bias={near ? { center: near, radiusMeters: 30_000 } : undefined}
          />
        </View>
      </Field>

      {point ? (
        <PressScale style={styles.preview} onPress={() => setMapOpen(true)} accessibilityRole="button" accessibilityLabel="Move the pin on the map" testID="move-pin">
          <PinMap point={point} still style={StyleSheet.absoluteFill} />
          <View style={styles.previewTag}>
            <Ionicons name="move-outline" size={16} color={color.ink} />
            <Text style={styles.previewText}>Move the pin</Text>
          </View>
        </PressScale>
      ) : (
        <View style={styles.ways}>
          <Button title="Use my current location" variant="secondary" size="md" icon="locate" loading={place.locating} onPress={() => void place.useHere()} testID="delivery-here" />
          <Button title="Point to it on the map" variant="outline" size="md" icon="map-outline" onPress={() => setMapOpen(true)} testID="delivery-map" />
        </View>
      )}

      <Text style={[type.caption, rough && { color: color.warn }]} accessibilityLiveRegion="polite">
        {!point
          ? place.text ? "Choose the place from the list, or point to it on the map: the rider needs the exact spot." : "The rider is sent to the exact spot you choose."
          : rough
            ? `Your phone places you within about ${Math.round(place.accuracy ?? 0)} m. Check the pin on the map.`
            : "The rider is sent to this exact spot."}
      </Text>

      <TextField
        testID="delivery-note"
        label="Landmark or note (optional)"
        placeholder="Green gate next to the spaza"
        hint={noteHint ?? "The rider reads this at your door."}
        value={place.note}
        onChangeText={place.setNote}
        maxLength={200}
      />

      <SpotOnMap
        open={mapOpen}
        start={point ?? near ?? FALLBACK}
        near={near}
        onClose={() => setMapOpen(false)}
        onChoose={(at) => { setMapOpen(false); void place.pinAt(at); }}
      />
    </View>
  );
}

/** The whole screen as a map: search moves it, a thumb moves it, the pin stays in the middle. */
function SpotOnMap({ open, start, near, onClose, onChoose }: {
  open: boolean;
  start: LatLng;
  near?: LatLng | null;
  onClose: () => void;
  onChoose: (at: LatLng) => void;
}) {
  const maps = useMapsClient();
  const [target, setTarget] = useState(start);
  const [at, setAt] = useState(start);
  const [text, setText] = useState("");

  useEffect(() => {
    if (!open) return;
    setTarget(start);
    setAt(start);
    setText("");
    // Only as it opens: while it is open the person moves the map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  return (
    <Modal visible={open} animationType="slide" onRequestClose={onClose}>
      <SafeAreaProvider>
        <View style={styles.page}>
          {open ? <PinMap point={target} onMoved={setAt} style={StyleSheet.absoluteFill} testID="spot-map" /> : null}
          <SafeAreaView style={styles.over} edges={["top", "bottom"]} pointerEvents="box-none">
            <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.over} pointerEvents="box-none">
              <View style={styles.top} pointerEvents="box-none">
                <IconButton icon="arrow-back" label="Back without changing the spot" onPress={onClose} style={styles.back} />
                <View style={[styles.box, styles.search]}>
                  <Ionicons name="search" size={18} color={color.muted} />
                  <AddressAutocomplete
                    testID="spot-search"
                    client={maps}
                    placeholder="Search another place"
                    value={text}
                    onChangeText={setText}
                    clearLabel="Clear the search"
                    onSelect={(address) => { setText(address.formatted); setTarget({ lat: address.lat, lng: address.lng }); setAt({ lat: address.lat, lng: address.lng }); }}
                    bias={near ? { center: near, radiusMeters: 30_000 } : undefined}
                  />
                </View>
              </View>
              <View style={{ flex: 1 }} pointerEvents="none" />
              <FrostPanel style={styles.bottom}>
                <Text style={type.heading} accessibilityRole="header">Put the pin on the door</Text>
                <Text style={[type.caption, { marginTop: space.xs, marginBottom: space.md }]}>
                  Move the map under the pin. Zoom in to see the gate; Satellite shows the roofs.
                </Text>
                <Button title="Deliver to this spot" onPress={() => onChoose(at)} fullWidth testID="choose-spot" />
              </FrostPanel>
            </KeyboardAvoidingView>
          </SafeAreaView>
        </View>
      </SafeAreaProvider>
    </Modal>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: size.field,
    backgroundColor: color.canvas, borderRadius: radius.md, paddingHorizontal: space.lg,
    borderWidth: 1.5, borderColor: color.line, zIndex: 30,
  },
  ways: { gap: space.sm },
  preview: { height: 156, borderRadius: radius.lg, overflow: "hidden", backgroundColor: color.sunken },
  previewTag: {
    position: "absolute", right: space.md, bottom: space.md, flexDirection: "row", alignItems: "center", gap: space.xs,
    minHeight: 36, paddingHorizontal: space.md, borderRadius: radius.pill, backgroundColor: color.canvas,
  },
  previewText: { ...type.label, color: color.ink },
  page: { flex: 1, backgroundColor: color.sunken },
  over: { flex: 1 },
  top: { flexDirection: "row", alignItems: "center", gap: space.sm, padding: space.lg, zIndex: 30 },
  back: { backgroundColor: color.canvas },
  search: { flex: 1, borderRadius: radius.pill },
  bottom: { margin: space.lg },
});
