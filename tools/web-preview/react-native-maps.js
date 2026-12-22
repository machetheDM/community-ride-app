/**
 * Stands in for react-native-maps in the desktop browser preview (docs/demo-guide.md).
 *
 * react-native-maps draws Google Maps on a phone and has no web build. The browser draws an
 * abstract town instead (the same streets as the apps' MapCanvas, round 3), with a chip that
 * says so: it is not a map of anywhere and shows no route. On a phone the real map is used.
 * A map that lets itself be moved (PinMap, for the exact delivery spot) can be dragged and zoomed
 * here too: the drawing slides and the point it reports changes with it.
 * Metro swaps it in for web only (apps/*\/metro.config.js), and it throws in a production bundle.
 */
import React from "react";
import { PanResponder, Text, View } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";

// Like the secure-store stand-in: the web preview is for a laptop; the apps ship to phones.
if (process.env.NODE_ENV === "production") {
  throw new Error("The web preview is for development only; the apps ship to phones.");
}

// The apps' theme.ts values for sunken, block, street, muted and canvas; this file sits
// outside the apps, so it cannot import their theme.
const SUNKEN = "#ECEBE6";
const BLOCK = "#E2E1DB";
const STREET = "#FFFFFF";
const MUTED = "#62635F";
const CANVAS = "#FFFFFF";

const STREETS = [
  "M -20 520 L 420 380",
  "M 120 -20 L 210 820",
  "M -20 160 C 120 200, 260 120, 420 190",
  "M -20 330 L 420 250",
  "M -20 700 L 420 600",
  "M 300 -20 L 360 820",
  "M 30 -20 L 80 820",
];
const BLOCKS = [
  [10, 20, 90, 110], [140, 10, 140, 120], [320, 40, 70, 100],
  [10, 220, 90, 80], [150, 230, 120, 70], [310, 210, 80, 60],
  [10, 400, 90, 90], [150, 380, 130, 110], [320, 330, 70, 130],
  [10, 580, 90, 110], [150, 560, 130, 120], [320, 520, 70, 160],
  [20, 740, 80, 50], [160, 720, 120, 70], [320, 720, 70, 70],
];

const h = React.createElement;

function MapView({ style, initialRegion, scrollEnabled, onRegionChangeComplete, ref }) {
  const box = React.useRef({ width: 1, height: 1 });
  const region = React.useRef(initialRegion);
  const from = React.useRef(initialRegion);
  const report = React.useRef(onRegionChangeComplete);
  report.current = onRegionChangeComplete;
  // How far the drawing has slid, in pixels; it wraps, so there is always town under the pin.
  const [slid, setSlid] = React.useState({ x: 0, y: 0 });
  const slidFrom = React.useRef(slid);

  React.useImperativeHandle(ref, () => ({
    fitToCoordinates() {},
    animateToRegion(next) {
      region.current = next;
      report.current?.(next);
    },
  }), []);

  const pan = React.useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) + Math.abs(g.dy) > 3,
        onPanResponderGrant: () => {
          from.current = region.current;
          setSlid((s) => (slidFrom.current = s));
        },
        onPanResponderMove: (_e, g) => {
          const { width, height } = box.current;
          const r = from.current;
          region.current = { ...r, latitude: r.latitude + (g.dy / height) * r.latitudeDelta, longitude: r.longitude - (g.dx / width) * r.longitudeDelta };
          setSlid({ x: (slidFrom.current.x + g.dx) % 200, y: (slidFrom.current.y + g.dy) % 200 });
        },
        onPanResponderRelease: () => report.current?.(region.current),
      }),
    [],
  );
  const moves = scrollEnabled && onRegionChangeComplete ? pan.panHandlers : {};

  return h(
    View,
    { ...moves, onLayout: (e) => (box.current = e.nativeEvent.layout), style: [style, { backgroundColor: SUNKEN, overflow: "hidden" }] },
    h(
      Svg,
      {
        width: "100%", height: "100%", viewBox: "0 0 400 800", preserveAspectRatio: "xMidYMid slice",
        style: { position: "absolute", transform: [{ translateX: slid.x }, { translateY: slid.y }, { scale: scrollEnabled && onRegionChangeComplete ? 2 : 1 }] },
      },
      ...BLOCKS.map(([x, y, w, hh], i) => h(Rect, { key: `b${i}`, x, y, width: w, height: hh, rx: 10, fill: BLOCK })),
      ...STREETS.map((d, i) => h(Path, { key: `s${i}`, d, stroke: STREET, strokeWidth: i < 3 ? 18 : 10, strokeLinecap: "round", fill: "none" })),
    ),
    h(
      View,
      { style: { position: "absolute", right: 10, bottom: 10, backgroundColor: CANVAS, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 } },
      h(Text, { style: { color: MUTED, fontSize: 11 } }, "Map stand-in · the real map shows on a phone"),
    ),
  );
}

const Nothing = () => null;

export default MapView;
export { MapView, Nothing as Marker, Nothing as Polyline, Nothing as Circle, Nothing as Callout };
export const PROVIDER_GOOGLE = "google";
export const PROVIDER_DEFAULT = null;
