import React, { useId } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from "react-native-svg";
import { color } from "@/constants/theme";

/** The map's grid: a row of dots 24 points apart is one dashed line with round ends. */
const DOT_GAP = 24;

interface Props {
  width: number;
  /** Where the ground meets the left and right edge of the screen. */
  edge: number;
  /** How far the curve's control point hangs below `edge`; the ground itself hangs half of it. */
  dip?: number;
  /** Draws the route along the curve: a brand green road, a live line on it, and three stops. */
  road?: boolean;
}

/** How tall the drawing is, for a parent that has to make room for it. */
export const groundHeight = (edge: number, dip = 0, road = false) => Math.ceil(edge + dip / 2 + (road ? 24 : 0));

/**
 * The deep green ground of the welcome screen, the splash and the top of home, with its one soft
 * light: the only gradient in the apps (the owner's decision, 22 December 2026), from `deepLight`
 * to `deep`. White is 9.17:1 at its brightest point. Decoration: a screen reader skips it.
 */
export const DeepGround = React.memo(function DeepGround({ width, edge, dip = 0, road = false }: Props) {
  const height = groundHeight(edge, dip, road);
  // Its own name: in a browser two tabs' drawings share one page, and a hidden one's light paints nothing.
  const light = `soft-light-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const shape = `M0 0H${width}V${edge}Q${width / 2} ${edge + dip} 0 ${edge}Z`;
  const curve = `M-24 ${edge - 17}Q${width / 2} ${edge + dip + 2} ${width + 24} ${edge - 17}`;
  const onCurve = (x: number) => {
    const t = (x + 24) / (width + 48);
    return ((1 - t) ** 2 + t * t) * (edge - 17) + 2 * t * (1 - t) * (edge + dip + 2);
  };
  // Rows of dots, each only as long as the ground is wide at that height.
  let dots = "";
  for (let y = DOT_GAP / 2; y < edge + dip / 2 - 6; y += DOT_GAP) {
    const below = Math.max(0, y - edge) / Math.max(dip / 2, 1);
    const inset = below > 0 ? (width / 2) * (1 - Math.sqrt(1 - Math.min(1, below))) : 0;
    const from = Math.ceil(inset / DOT_GAP) * DOT_GAP + DOT_GAP / 2;
    if (from < width - inset) dots += `M${from} ${y}H${width - inset}`;
  }
  return (
    <View style={[StyleSheet.absoluteFill, { height }]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={width} height={height}>
        <Defs>
          <RadialGradient id={light} gradientUnits="userSpaceOnUse" cx={width * 0.58} cy={edge * 0.68} rx={width * 1.12} ry={width * 1.12} fx={width * 0.58} fy={edge * 0.68}>
            <Stop offset={0} stopColor={color.deepLight} />
            <Stop offset={1} stopColor={color.deep} />
          </RadialGradient>
        </Defs>
        <Path d={shape} fill={`url(#${light})`} />
        <Path d={dots} stroke={color.live} strokeOpacity={0.2} strokeWidth={2.4} strokeLinecap="round" strokeDasharray={[0.01, DOT_GAP]} fill="none" />
        {road ? (
          <>
            <Path d={curve} fill="none" stroke={color.brand} strokeWidth={34} />
            <Path d={curve} fill="none" stroke={color.live} strokeWidth={5} />
            {[34, width / 2, width - 34].map((x) => (
              <Circle key={x} cx={x} cy={onCurve(x)} r={8} fill={color.canvas} stroke={color.live} strokeWidth={5} />
            ))}
          </>
        ) : null}
      </Svg>
    </View>
  );
});
