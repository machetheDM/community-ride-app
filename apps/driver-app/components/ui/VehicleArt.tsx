import React from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Circle, Ellipse, G, Path, Rect } from "react-native-svg";
import { color } from "@/constants/theme";

export type VehicleKind = "SEDAN" | "MINIVAN" | "BAKKIE" | "SCOOTER" | "BICYCLE" | "MINIBUS";

/**
 * Our own top-down vehicles, nose up, in greys with a soft shadow (round 3). Drawn from simple
 * shapes for this app; we own no vehicle photographs and copy none. `size` is the height.
 */
export function VehicleArt({ type, size = 120, style }: { type: VehicleKind | string; size?: number; style?: StyleProp<ViewStyle> }) {
  const draw = ART[type as VehicleKind] ?? ART.SEDAN;
  return (
    <View style={[{ width: size * 0.6, height: size }, style]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width="100%" height="100%" viewBox="0 0 120 200">
        <Ellipse cx={62} cy={104} rx={46} ry={92} fill={color.ink} fillOpacity={0.1} />
        {draw()}
      </Svg>
    </View>
  );
}

const body = color.lineStrong;
const roof = color.canvas;
const glass = color.ink2;
const tyre = color.ink;
const trim = color.subtle;

function Wheels({ front, rear, x1 = 18, x2 = 94, w = 8, h = 26 }: { front: number; rear: number; x1?: number; x2?: number; w?: number; h?: number }) {
  return (
    <G>
      {[front, rear].flatMap((y) => [x1, x2].map((x) => <Rect key={`${x}-${y}`} x={x} y={y} width={w} height={h} rx={3} fill={tyre} />))}
    </G>
  );
}

const ART: Record<VehicleKind, () => React.ReactElement> = {
  SEDAN: () => (
    <G>
      <Wheels front={38} rear={136} />
      <Rect x={22} y={12} width={76} height={176} rx={30} fill={body} />
      <Path d="M30 62 Q60 46 90 62 L86 82 Q60 74 34 82 Z" fill={glass} />
      <Rect x={34} y={84} width={52} height={56} rx={10} fill={roof} />
      <Path d="M34 142 Q60 150 86 142 L88 158 Q60 166 32 158 Z" fill={glass} />
      <Rect x={14} y={70} width={10} height={6} rx={3} fill={body} />
      <Rect x={96} y={70} width={10} height={6} rx={3} fill={body} />
      <Rect x={30} y={18} width={14} height={6} rx={3} fill={roof} />
      <Rect x={76} y={18} width={14} height={6} rx={3} fill={roof} />
    </G>
  ),
  MINIVAN: () => (
    <G>
      <Wheels front={34} rear={142} />
      <Rect x={22} y={10} width={76} height={182} rx={20} fill={body} />
      <Path d="M28 46 Q60 34 92 46 L88 64 Q60 58 32 64 Z" fill={glass} />
      <Rect x={32} y={66} width={56} height={110} rx={10} fill={roof} />
      <Rect x={40} y={80} width={40} height={4} rx={2} fill={trim} />
      <Rect x={40} y={150} width={40} height={4} rx={2} fill={trim} />
      <Rect x={14} y={54} width={10} height={6} rx={3} fill={body} />
      <Rect x={96} y={54} width={10} height={6} rx={3} fill={body} />
    </G>
  ),
  BAKKIE: () => (
    <G>
      <Wheels front={34} rear={142} />
      <Rect x={22} y={10} width={76} height={182} rx={22} fill={body} />
      <Path d="M30 50 Q60 38 90 50 L86 68 Q60 62 34 68 Z" fill={glass} />
      <Rect x={34} y={70} width={52} height={30} rx={8} fill={roof} />
      <Rect x={30} y={106} width={60} height={78} rx={6} fill={trim} />
      <Rect x={36} y={112} width={48} height={66} rx={4} fill={body} />
      <Rect x={14} y={58} width={10} height={6} rx={3} fill={body} />
      <Rect x={96} y={58} width={10} height={6} rx={3} fill={body} />
    </G>
  ),
  MINIBUS: () => (
    <G>
      <Wheels front={28} rear={152} />
      <Rect x={20} y={6} width={80} height={190} rx={16} fill={body} />
      <Path d="M26 34 Q60 24 94 34 L90 50 Q60 44 30 50 Z" fill={glass} />
      <Rect x={30} y={52} width={60} height={136} rx={8} fill={roof} />
      {[68, 92, 116, 140, 164].map((y) => <Rect key={y} x={36} y={y} width={48} height={3} rx={1.5} fill={trim} />)}
      <Rect x={12} y={40} width={10} height={6} rx={3} fill={body} />
      <Rect x={98} y={40} width={10} height={6} rx={3} fill={body} />
    </G>
  ),
  SCOOTER: () => (
    <G>
      <Rect x={54} y={12} width={12} height={34} rx={6} fill={tyre} />
      <Rect x={54} y={152} width={12} height={36} rx={6} fill={tyre} />
      <Rect x={30} y={44} width={60} height={7} rx={3.5} fill={glass} />
      <Path d="M46 52 Q60 40 74 52 L78 150 Q60 164 42 150 Z" fill={body} />
      <Ellipse cx={60} cy={118} rx={13} ry={26} fill={roof} />
      <Circle cx={60} cy={60} r={6} fill={trim} />
    </G>
  ),
  BICYCLE: () => (
    <G>
      <Rect x={56} y={16} width={8} height={48} rx={4} fill={tyre} />
      <Rect x={56} y={136} width={8} height={48} rx={4} fill={tyre} />
      <Rect x={34} y={56} width={52} height={6} rx={3} fill={glass} />
      <Rect x={57} y={58} width={6} height={86} rx={3} fill={body} />
      <Ellipse cx={60} cy={122} rx={9} ry={14} fill={roof} />
    </G>
  ),
};
