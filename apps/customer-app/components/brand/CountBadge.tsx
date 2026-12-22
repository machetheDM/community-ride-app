import React from "react";
import { StyleSheet, View, type ViewInstance } from "react-native";
import { color, radius } from "@/constants/theme";
import { Bump, RollNumber } from "@/components/ui";

/** How many things are in the basket: the one place besides the logo that is yellow. Ink on it is 11.21:1. */
export const CountBadge = React.forwardRef<ViewInstance, { count: number; size?: number }>(function CountBadge({ count, size = 48 }, ref) {
  return (
    <Bump value={count}>
      <View ref={ref} collapsable={false} style={[styles.badge, { minWidth: size, height: size }]}>
        <RollNumber value={count} style={[styles.text, { fontSize: size * 0.42 }]} />
      </View>
    </Bump>
  );
});

const styles = StyleSheet.create({
  badge: { borderRadius: radius.pill, backgroundColor: color.spark, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 },
  text: { fontWeight: "800", color: color.ink, fontVariant: ["tabular-nums"] },
});
