import React from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { color } from "@/constants/theme";
import { DOOR, GRID, HEAD, HOME, NODE, PIN, ROUTE, SIDE_ROAD, START, STREET } from "./k-route";

/** The logo, for a deep green ground: the street is white. `Splash.tsx` draws the same parts moving. */
export function KMark({ size = 40, label, style }: { size?: number; label?: string; style?: StyleProp<ViewStyle> }) {
  // The label sits on a view, not on the drawing: the browser preview hands an Svg's props to the page.
  return (
    <View style={[{ width: size, height: size }, style]} accessible={Boolean(label)} accessibilityRole={label ? "image" : undefined} accessibilityLabel={label}>
      <Svg width={size} height={size} viewBox={`0 0 ${GRID} ${GRID}`}>
        <Path d={STREET} stroke={color.canvas} strokeWidth={112} strokeLinecap="round" />
        <Path d={SIDE_ROAD} stroke={color.canvas} strokeWidth={112} />
        <Path d={ROUTE} fill="none" stroke={color.deep} strokeWidth={152} strokeLinecap="round" strokeLinejoin="round" />
        <Path d={ROUTE} fill="none" stroke={color.live} strokeWidth={112} strokeLinecap="round" strokeLinejoin="round" />
        <Path d={ROUTE} fill="none" stroke={color.brandStrong} strokeWidth={16} strokeLinejoin="round" />
        <Circle cx={NODE.x} cy={NODE.y} r={20} fill={color.brandStrong} />
        <Circle cx={START.x} cy={START.y} r={34} fill={color.deep} />
        <Circle cx={START.x} cy={START.y} r={15} fill={color.canvas} />
        <Path d={PIN} fill={color.live} stroke={color.live} strokeWidth={16} strokeLinejoin="round" />
        <Circle cx={HEAD.x} cy={HEAD.y} r={110} fill={color.deep} />
        <Path d={HOME} fill={color.canvas} stroke={color.canvas} strokeWidth={10} strokeLinejoin="round" />
        <Path d={DOOR} fill={color.spark} />
      </Svg>
    </View>
  );
}

/** The light in the home's door alone, over the same grid: the last thing the splash turns on. */
export function DoorLight() {
  return (
    <Svg width="100%" height="100%" viewBox={`0 0 ${GRID} ${GRID}`}>
      <Path d={DOOR} fill={color.spark} />
    </Svg>
  );
}
