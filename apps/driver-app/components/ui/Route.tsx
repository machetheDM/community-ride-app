import React from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { color, radius, shadow, space, type } from "@/constants/theme";
import { FrostPanel } from "./Frost";

/** One end of a trip: where it starts or where it ends. */
export interface RouteStop {
  /** "From", "Pickup", "Store": a word or two. */
  label: string;
  /** The place, as a person says it: "Mama's Kitchen", "TEST Clinic". */
  title: string;
  /** An address or a note under it. */
  detail?: string | null;
}

/** A value on each side of an arrow under the stops: "10:30 · Your location → 10:55 · Destination". */
export interface RouteTimes {
  from: { value: string; label: string };
  to: { value: string; label: string };
}

interface RouteCardProps {
  from: RouteStop;
  to: RouteStop;
  times?: RouteTimes | null;
  /** Above the stops: a job's name and what it pays. */
  header?: React.ReactNode;
  /** Something under the stops and times: a vehicle, a fare, a button. */
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  /** `frost` floats over a map (round 3); `solid` is a white card on the grey page. */
  tone?: "solid" | "frost";
}

/**
 * The trip at a glance (docs/ui/round-2-direction.md): where from, where to, joined by a
 * rail, and optionally the times on a grey band under them. The same card in both apps,
 * for a ride, a delivery, an event trip and a history row, so a trip always reads the same way.
 */
export function RouteCard({ from, to, times, header, children, style, testID, tone = "solid" }: RouteCardProps) {
  const label = `${from.label}: ${from.title}. ${to.label}: ${to.title}.${times ? ` ${times.from.value} to ${times.to.value}.` : ""}`;
  const inner = (
    <>
      {header ? <View style={styles.header}>{header}</View> : null}
      <View style={styles.stops}>
        <Stop stop={from} icon="radio-button-on" first />
        <Stop stop={to} icon="location" />
      </View>
      {times ? (
        <View style={styles.times}>
          <View style={{ flex: 1 }}>
            <Text style={type.bodyStrong}>{times.from.value}</Text>
            <Text style={type.caps} numberOfLines={1}>{times.from.label}</Text>
          </View>
          <Ionicons name="arrow-forward" size={18} color={color.ink} />
          <View style={{ flex: 1, alignItems: "flex-end" }}>
            <Text style={type.bodyStrong}>{times.to.value}</Text>
            <Text style={type.caps} numberOfLines={1}>{times.to.label}</Text>
          </View>
        </View>
      ) : null}
      {children ? <View style={styles.extra}>{children}</View> : null}
    </>
  );
  if (tone === "frost") {
    return (
      <View testID={testID} style={style} accessibilityLabel={label}>
        <FrostPanel padded={false}>{inner}</FrostPanel>
      </View>
    );
  }
  return (
    // Two views: iOS clips a shadow on a view that also clips its children (overflow: hidden).
    <View testID={testID} style={[styles.lift, style]} accessibilityLabel={label}>
      <View style={styles.card}>{inner}</View>
    </View>
  );
}

function Stop({ stop, icon, first }: { stop: RouteStop; icon: React.ComponentProps<typeof Ionicons>["name"]; first?: boolean }) {
  return (
    <View style={styles.stop} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <View style={styles.rail}>
        <View style={[styles.pin, !first && styles.pinEnd]}>
          <Ionicons name={icon} size={16} color={first ? color.ink : color.canvas} />
        </View>
        {first ? <View style={styles.railLine} /> : null}
      </View>
      <View style={styles.stopText}>
        <Text style={type.caps}>{stop.label}</Text>
        {/* Two lines: an address cut short loses what a driver needs to find it. */}
        <Text style={type.heading} numberOfLines={2}>{stop.title}</Text>
        {stop.detail ? <Text style={type.caption} numberOfLines={2}>{stop.detail}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  lift: { borderRadius: radius.xl, backgroundColor: color.canvas, ...shadow.card },
  card: { borderRadius: radius.xl, overflow: "hidden" },
  header: { paddingHorizontal: space.lg, paddingTop: space.lg },
  stops: { padding: space.lg, paddingBottom: space.md },
  stop: { flexDirection: "row", gap: space.md },
  rail: { alignItems: "center", width: 32 },
  pin: {
    width: 32, height: 32, borderRadius: 16, backgroundColor: color.surface,
    alignItems: "center", justifyContent: "center",
  },
  // The destination: the one red pin, as on the reference's map (theme.ts `pin`).
  pinEnd: { backgroundColor: color.pin },
  railLine: { width: 2, flex: 1, minHeight: 12, backgroundColor: color.line, marginVertical: space.xs },
  stopText: { flex: 1, gap: 1, paddingBottom: space.md },
  times: {
    flexDirection: "row", alignItems: "center", gap: space.md,
    backgroundColor: color.surface, paddingHorizontal: space.lg, paddingVertical: space.md,
  },
  extra: { padding: space.lg, gap: space.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
});
