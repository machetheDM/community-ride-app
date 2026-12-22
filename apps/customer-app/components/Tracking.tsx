import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { PulseDot, RouteFill, RouteRunner, SlideUp } from "@/components/ui";
import { color, radius, shadow, space, type } from "@/constants/theme";

/**
 * What following something to the door looks like: an order from a store, a shopping list, a
 * pharmacy order. One set of parts, so all three read the same.
 */

/** Where it is now, in a few words that slide in when they change; `moving` runs a stop along a route. */
export function StatusPanel({ title, off, moving, children }: { title: string; off?: boolean; moving?: boolean; children?: React.ReactNode }) {
  return (
    <View style={[styles.status, off && styles.statusOff]}>
      <SlideUp key={title} distance={14}>
        <Text style={[styles.statusTitle, off && { color: color.danger }]} accessibilityRole="header" accessibilityLiveRegion="polite">{title}</Text>
      </SlideUp>
      {children}
      {moving ? <RouteRunner width={180} style={{ marginTop: space.xs }} /> : null}
    </View>
  );
}

/** The code the rider needs at the door. */
export function CodeCard({ label, code, children }: { label: string; code: string; children: React.ReactNode }) {
  return (
    <SlideUp style={styles.codeCard}>
      <Text style={[type.overline, { color: color.onInkMuted }]}>{label}</Text>
      <Text style={styles.code} testID="handover-code">{code.split("").join(" ")}</Text>
      <Text style={styles.codeNote}>{children}</Text>
    </SlideUp>
  );
}

/** The steps to the door. `at` is the step it is on now; the line fills as each is done. */
export function StepRail({ steps, at, finished }: { steps: readonly string[]; at: number; finished: boolean }) {
  return (
    <>
      {steps.map((step, index) => {
        const done = at > index || finished;
        const current = at === index && !finished;
        return (
          <View key={step} style={styles.stepRow} accessible accessibilityLabel={`${step}${done ? ", done" : current ? ", now" : ""}`}>
            <View style={styles.stepRail}>
              {current ? <View style={styles.stepNow}><PulseDot size={12} /></View> : (
                <View style={[styles.stepDot, done && styles.stepDotDone]}>
                  {done ? <Ionicons name="checkmark" size={12} color={color.onInk} /> : null}
                </View>
              )}
              {index < steps.length - 1 ? <RouteFill vertical on={done} fill={color.brand} style={styles.stepLine} /> : null}
            </View>
            <Text style={[styles.stepText, (done || current) && { color: color.ink }, current && { fontWeight: "700" }]}>{step}</Text>
          </View>
        );
      })}
    </>
  );
}

const styles = StyleSheet.create({
  status: { backgroundColor: color.brandSoft, borderRadius: radius.xl, padding: space.xl, gap: space.xs },
  statusOff: { backgroundColor: color.dangerSoft },
  statusTitle: { ...type.title, fontSize: 20, color: color.brand },
  codeCard: { backgroundColor: color.ink, borderRadius: radius.xl, padding: space.xl, gap: space.sm, alignItems: "center", ...shadow.float },
  code: { fontSize: 44, fontWeight: "800", color: color.onInk, letterSpacing: 8, fontVariant: ["tabular-nums"] },
  codeNote: { ...type.body, fontSize: 14, color: color.onInkMuted, textAlign: "center" },
  stepRow: { flexDirection: "row", alignItems: "flex-start", gap: space.md },
  stepRail: { alignItems: "center", width: 22 },
  stepDot: {
    width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: color.lineStrong, backgroundColor: color.canvas,
    alignItems: "center", justifyContent: "center",
  },
  stepDotDone: { backgroundColor: color.brand, borderColor: color.brand },
  stepNow: { width: 22, height: 22, alignItems: "center", justifyContent: "center" },
  stepLine: { width: 2, height: 18, backgroundColor: color.line },
  stepText: { ...type.body, color: color.muted, paddingTop: 1, flex: 1 },
});
