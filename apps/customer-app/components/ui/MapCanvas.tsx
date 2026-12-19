import React from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";
import { color } from "@/constants/theme";

/**
 * A drawn town, behind the panels where no live map is shown: before a pickup is chosen, and
 * in the browser preview (round 3). Our own abstract streets and blocks, in greys; it is not a
 * map of anywhere and shows no place, so it never stands in for a real route.
 */
export function MapCanvas({ style }: { style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: color.sunken }, style]} pointerEvents="none"
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width="100%" height="100%" viewBox="0 0 400 800" preserveAspectRatio="xMidYMid slice">
        {BLOCKS.map(([x, y, w, h], i) => (
          <Rect key={i} x={x} y={y} width={w} height={h} rx={10} fill={color.block} />
        ))}
        {STREETS.map((d, i) => (
          <Path key={i} d={d} stroke={color.street} strokeWidth={i < 3 ? 18 : 10} strokeLinecap="round" fill="none" />
        ))}
      </Svg>
    </View>
  );
}

// A loose grid tilted a little, one long avenue and one curved road: enough to read as a town.
const STREETS = [
  "M -20 520 L 420 380",
  "M 120 -20 L 210 820",
  "M -20 160 C 120 200, 260 120, 420 190",
  "M -20 330 L 420 250",
  "M -20 700 L 420 600",
  "M 300 -20 L 360 820",
  "M 30 -20 L 80 820",
];
const BLOCKS: [number, number, number, number][] = [
  [10, 20, 90, 110], [140, 10, 140, 120], [320, 40, 70, 100],
  [10, 220, 90, 80], [150, 230, 120, 70], [310, 210, 80, 60],
  [10, 400, 90, 90], [150, 380, 130, 110], [320, 330, 70, 130],
  [10, 580, 90, 110], [150, 560, 130, 120], [320, 520, 70, 160],
  [20, 740, 80, 50], [160, 720, 120, 70], [320, 720, 70, 70],
];
