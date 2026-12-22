import React, { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import MapView, { PROVIDER_GOOGLE, type Region } from "react-native-maps";
import type { LatLng } from "../types";

export interface PinMapProps {
  /** Where the pin points. A new value moves the map there. */
  point: LatLng;
  /** The map came to rest with the pin here. */
  onMoved?: (point: LatLng) => void;
  /** A picture of the place: no dragging, no zoom buttons. */
  still?: boolean;
  style?: object;
  testID?: string;
}

/** About 400 m across: houses and gates can be told apart. */
const CLOSE = 0.0035;
const MIN_DELTA = 0.0007;
const MAX_DELTA = 0.6;
/** Closer than this is the same spot: the map settling, not a person moving it. */
const SAME = 0.000001;

/**
 * Points to one exact place: the pin stays in the middle and the map moves under it, so a thumb
 * never covers the spot being chosen. Pinch, or the two buttons, to zoom. "Satellite" shows roofs,
 * for streets with no name. It calls no billed Maps service: the map itself is free.
 */
export function PinMap({ point, onMoved, still = false, style, testID }: PinMapProps) {
  const map = useRef<MapView | null>(null);
  const region = useRef<Region>({ latitude: point.lat, longitude: point.lng, latitudeDelta: CLOSE, longitudeDelta: CLOSE });
  const [first] = useState(region.current);
  const [satellite, setSatellite] = useState(false);

  useEffect(() => {
    const now = region.current;
    if (Math.abs(now.latitude - point.lat) < SAME && Math.abs(now.longitude - point.lng) < SAME) return;
    region.current = { latitude: point.lat, longitude: point.lng, latitudeDelta: CLOSE, longitudeDelta: CLOSE };
    map.current?.animateToRegion(region.current, 320);
  }, [point.lat, point.lng]);

  const zoom = (by: number) => {
    const delta = Math.min(MAX_DELTA, Math.max(MIN_DELTA, region.current.latitudeDelta * by));
    region.current = { ...region.current, latitudeDelta: delta, longitudeDelta: delta };
    map.current?.animateToRegion(region.current, 200);
  };

  return (
    <View style={[styles.container, style]} testID={testID} pointerEvents={still ? "none" : "auto"}>
      <MapView
        ref={map}
        provider={PROVIDER_GOOGLE}
        style={StyleSheet.absoluteFill}
        initialRegion={first}
        mapType={satellite ? "hybrid" : "standard"}
        scrollEnabled={!still}
        zoomEnabled={!still}
        rotateEnabled={false}
        pitchEnabled={false}
        showsUserLocation={!still}
        showsMyLocationButton={false}
        toolbarEnabled={false}
        onRegionChangeComplete={(next: Region) => {
          region.current = next;
          if (!still) onMoved?.({ lat: next.latitude, lng: next.longitude });
        }}
      />
      <View style={styles.middle} pointerEvents="none">
        <View style={styles.pin}>
          <View style={styles.head}><View style={styles.eye} /></View>
          <View style={styles.stem} />
        </View>
      </View>
      {still ? null : (
        <View style={styles.tools}>
          <TouchableOpacity style={styles.tool} onPress={() => zoom(0.5)} accessibilityRole="button" accessibilityLabel="Zoom in">
            <View style={styles.bar} />
            <View style={[styles.bar, { transform: [{ rotate: "90deg" }] }]} />
          </TouchableOpacity>
          <TouchableOpacity style={styles.tool} onPress={() => zoom(2)} accessibilityRole="button" accessibilityLabel="Zoom out">
            <View style={styles.bar} />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tool, styles.kind]}
            onPress={() => setSatellite((on) => !on)}
            accessibilityRole="switch"
            accessibilityState={{ checked: satellite }}
            accessibilityLabel="Satellite picture"
          >
            <Text style={styles.kindText} maxFontSizeMultiplier={1.2}>{satellite ? "Map" : "Satellite"}</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );
}

const STEM = 14;
const HEAD = 30;

const styles = StyleSheet.create({
  container: { overflow: "hidden", backgroundColor: "#F4F4F1" },
  middle: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" },
  // Lifted by half its height, so its foot is the middle of the map.
  pin: { alignItems: "center", height: HEAD + STEM, marginBottom: HEAD + STEM },
  head: { width: HEAD, height: HEAD, borderRadius: HEAD / 2, backgroundColor: "#B42318", alignItems: "center", justifyContent: "center", borderWidth: 3, borderColor: "#FFFFFF" },
  eye: { width: 8, height: 8, borderRadius: 4, backgroundColor: "#FFFFFF" },
  stem: { width: 3, height: STEM, backgroundColor: "#B42318", borderBottomLeftRadius: 2, borderBottomRightRadius: 2 },
  tools: { position: "absolute", right: 12, top: "34%", gap: 8, alignItems: "flex-end" },
  tool: {
    width: 46, height: 46, borderRadius: 23, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center",
    borderWidth: 1, borderColor: "#E4E3DE",
  },
  kind: { width: "auto", paddingHorizontal: 14 },
  kindText: { color: "#141414", fontSize: 13, fontWeight: "700" },
  bar: { position: "absolute", width: 16, height: 2.5, borderRadius: 2, backgroundColor: "#141414" },
});
