import React from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { BlurView } from "expo-blur";
import { color, radius, shadow, space } from "@/constants/theme";

/**
 * A frosted panel over the map (round 3, the booking reference): the map blurred behind
 * translucent white, a brighter hairline as its bevel, a soft shadow under it. Two views,
 * because iOS drops the shadow of a view that clips (AGENTS.md, Footguns). In a browser
 * expo-blur uses CSS backdrop-filter.
 */
export function FrostPanel({
  children, style, padded = true, testID,
}: { children: React.ReactNode; style?: StyleProp<ViewStyle>; padded?: boolean; testID?: string }) {
  return (
    <View testID={testID} style={[styles.lift, style]}>
      <BlurView intensity={40} tint="light" style={styles.clip}>
        <View style={[styles.fill, padded && styles.pad]}>{children}</View>
      </BlurView>
    </View>
  );
}

const styles = StyleSheet.create({
  lift: { borderRadius: radius.xl, ...shadow.float },
  clip: { borderRadius: radius.xl, overflow: "hidden" },
  fill: {
    backgroundColor: color.frost,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: color.frostEdge,
  },
  pad: { padding: space.lg },
});
