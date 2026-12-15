/**
 * Stands in for react-native-maps in the desktop browser preview (docs/demo-guide.md).
 *
 * react-native-maps draws Google Maps on a phone and has no web build, so the browser
 * shows a plain panel where the map would be. On a phone the real map is used.
 * Metro swaps it in for web only (apps/*\/metro.config.js).
 */
import React from "react";
import { Text, View } from "react-native";

function MapView({ style }) {
  return React.createElement(
    View,
    { style: [style, { backgroundColor: "#ECEBE6", alignItems: "center", justifyContent: "center", overflow: "hidden" }] },
    React.createElement(Text, { style: { color: "#8A8B87", fontSize: 12 } }, "The map shows here on a phone"),
  );
}

const Nothing = () => null;

export default MapView;
export { MapView, Nothing as Marker, Nothing as Polyline, Nothing as Circle, Nothing as Callout };
export const PROVIDER_GOOGLE = "google";
export const PROVIDER_DEFAULT = null;
