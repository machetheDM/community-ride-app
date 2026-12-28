import React from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { Rise } from "@/components/ui";
import { BRAND } from "@/constants/brand";
import { headline } from "@/constants/fonts";
import { color, radius, rands, shadow, space, type } from "@/constants/theme";

export interface Owed { owed: number; limit: number; paused: boolean }

/** What is owed as a road towards the limit, so a pause never comes as a surprise. */
export function OwedMeter({ owed, limit, paused, style, children }: Owed & { style?: StyleProp<ViewStyle>; children?: React.ReactNode }) {
  const share = Math.min(1, Math.max(0, owed / limit));
  return (
    <Rise index={2} style={[styles.card, style]}>
      <View style={styles.owedTop}>
        <Text style={styles.owedLabel}>You owe {BRAND}</Text>
        <Text style={[styles.owedAmount, paused && { color: color.danger }]} maxFontSizeMultiplier={1.2}>{rands(owed)}</Text>
      </View>
      <View style={styles.road} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View style={[styles.roadDone, { width: `${share * 100}%` }, paused && { backgroundColor: color.danger }]} />
        <View style={styles.roadEnd} />
      </View>
      <View style={styles.ends}>
        <Text style={type.label}>R0</Text>
        <Text style={[type.label, paused && { color: color.danger }]}>{paused ? `Over R${limit}: new work is paused` : `New work pauses above R${limit}`}</Text>
      </View>
      {children}
    </Rise>
  );
}

const styles = StyleSheet.create({
  card: { padding: space.xl, borderRadius: 28, backgroundColor: color.canvas, ...shadow.card },
  owedTop: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: space.md },
  owedLabel: { ...headline, fontSize: 18, lineHeight: 24, letterSpacing: -0.4, color: color.ink, flexShrink: 1 },
  owedAmount: { ...headline, fontSize: 26, lineHeight: 32, letterSpacing: -1, color: color.ink },
  road: { height: 16, borderRadius: radius.pill, backgroundColor: color.line, marginTop: space.lg, marginBottom: space.sm, justifyContent: "center" },
  roadDone: { height: 16, borderRadius: radius.pill, backgroundColor: color.brand },
  roadEnd: { position: "absolute", right: 0, top: -5, width: 3, height: 26, borderRadius: 2, backgroundColor: color.ink },
  ends: { flexDirection: "row", justifyContent: "space-between", gap: space.md },
});
