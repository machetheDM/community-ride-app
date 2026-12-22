import React from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import Svg, { Path } from "react-native-svg";
import { color } from "@/constants/theme";

/**
 * A spaza shop's awning: how a store is recognised until it has photos of its own. Green and
 * white stripes, `stripes` of them across whatever width it is given.
 */
export const Awning = React.memo(function Awning({ stripes = 8, height = 30, drop = 11, style }: {
  stripes?: number;
  height?: number;
  /** How far each scallop hangs below the straight part. */
  drop?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const w = 24;
  const total = height + drop;
  return (
    <View style={[{ height: total }, style]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" viewBox={`0 0 ${stripes * w} ${total}`} preserveAspectRatio="none">
        {Array.from({ length: stripes }, (_, i) => (
          <Path
            key={i}
            d={`M${i * w} 0H${(i + 1) * w + 0.3}V${height}A${w / 2} ${drop} 0 0 1 ${i * w} ${height}Z`}
            fill={i % 2 ? color.canvas : color.brandStrong}
          />
        ))}
      </Svg>
    </View>
  );
});
