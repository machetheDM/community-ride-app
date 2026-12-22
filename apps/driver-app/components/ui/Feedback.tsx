import React, { useEffect, useRef } from "react";
import {
  Animated, Easing, StyleSheet, Text, View,
  type DimensionValue, type StyleProp, type ViewStyle,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { color, motion, radius, space, type } from "@/constants/theme";
import { Button } from "./Button";
import { easeOut, nativeDriver as native, useReduceMotion } from "./Motion";

interface EmptyStateProps {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  /** A picture in place of the icon. */
  art?: React.ReactNode;
  title: string;
  body?: string;
  /** One next step, so an empty screen is never a dead end. */
  action?: { title: string; onPress: () => void };
  tone?: "neutral" | "danger";
  compact?: boolean;
}

/** What a screen shows when it has nothing yet: why, and what to do next. */
export function EmptyState({ icon, art, title, body, action, tone = "neutral", compact }: EmptyStateProps) {
  const danger = tone === "danger";
  return (
    <View style={[styles.empty, compact && styles.emptyCompact]} accessibilityRole={danger ? "alert" : undefined}>
      {art ?? (
        <View style={[styles.emptyIcon, danger && { backgroundColor: color.dangerSoft }]}>
          <Ionicons name={icon} size={28} color={danger ? color.danger : color.ink} />
        </View>
      )}
      <Text style={[type.heading, styles.center]}>{title}</Text>
      {body ? <Text style={[type.body, styles.center, styles.emptyBody]}>{body}</Text> : null}
      {action ? (
        <Button
          title={action.title}
          onPress={action.onPress}
          variant={danger ? "outline" : "secondary"}
          size="md"
          fullWidth={false}
          style={styles.emptyAction}
        />
      ) : null}
    </View>
  );
}

/** A request failed: say so plainly and offer to try again. */
export function ErrorState({ message, onRetry, compact }: { message?: string; onRetry?: () => void; compact?: boolean }) {
  return (
    <EmptyState
      icon="cloud-offline-outline"
      tone="danger"
      title="Could not load this"
      body={message ?? "Check your connection and try again."}
      action={onRetry ? { title: "Try again", onPress: onRetry } : undefined}
      compact={compact}
    />
  );
}

/** A grey block that pulses gently where content is about to appear; still under reduce motion. */
export function Skeleton({
  width = "100%", height = 16, rounded = radius.sm, style,
}: { width?: DimensionValue; height?: number; rounded?: number; style?: StyleProp<ViewStyle> }) {
  const reduce = useReduceMotion();
  const pulse = useRef(new Animated.Value(0.55)).current;
  useEffect(() => {
    if (reduce) { pulse.setValue(0.8); return; }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.ease), useNativeDriver: native }),
        Animated.timing(pulse, { toValue: 0.55, duration: 700, easing: Easing.inOut(Easing.ease), useNativeDriver: native }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, reduce]);
  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ width, height, borderRadius: rounded, backgroundColor: color.sunken, opacity: pulse }, style]}
    />
  );
}

/** A stand-in for a list while it loads: rows shaped like the real ones. */
export function SkeletonList({ rows = 4, avatar = true }: { rows?: number; avatar?: boolean }) {
  return (
    <View accessibilityLabel="Loading" accessibilityRole="progressbar" style={styles.skeletonList}>
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} style={styles.skeletonRow}>
          {avatar ? <Skeleton width={44} height={44} rounded={radius.md} /> : null}
          <View style={styles.skeletonText}>
            <Skeleton width="62%" height={14} />
            <Skeleton width="38%" height={12} />
          </View>
        </View>
      ))}
    </View>
  );
}

type BannerTone = "info" | "warn" | "danger" | "brand";
const BANNER = {
  info: { bg: color.infoSoft, fg: color.info, icon: "information-circle" },
  warn: { bg: color.warnSoft, fg: color.warn, icon: "warning" },
  danger: { bg: color.dangerSoft, fg: color.danger, icon: "alert-circle" },
  brand: { bg: color.brandSoft, fg: color.brand, icon: "checkmark-circle" },
} as const;

/** A line of news inside a screen: an error from the server, a warning, a success. */
export function Banner({ tone = "info", title, body, style }: { tone?: BannerTone; title: string; body?: string; style?: StyleProp<ViewStyle> }) {
  const t = BANNER[tone];
  return (
    <View
      style={[styles.banner, { backgroundColor: t.bg }, style]}
      accessibilityRole={tone === "danger" || tone === "warn" ? "alert" : undefined}
      accessibilityLiveRegion="polite"
    >
      <Ionicons name={t.icon} size={20} color={t.fg} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={[styles.bannerTitle, { color: t.fg }]}>{title}</Text>
        {body ? <Text style={[type.caption, { color: color.ink2 }]}>{body}</Text> : null}
      </View>
    </View>
  );
}

/** Content arriving: fades and rises 8 points, once; there at once under reduce motion. */
export function FadeIn({ children, delay = 0, style }: { children: React.ReactNode; delay?: number; style?: StyleProp<ViewStyle> }) {
  const reduce = useReduceMotion();
  const v = useRef(new Animated.Value(reduce ? 1 : 0)).current;
  useEffect(() => {
    if (reduce) { v.setValue(1); return; }
    const a = Animated.timing(v, {
      toValue: 1, duration: motion.slow, delay, easing: easeOut, useNativeDriver: native,
    });
    a.start();
    return () => a.stop();
  }, [v, delay, reduce]);
  const translateY = v.interpolate({ inputRange: [0, 1], outputRange: [8, 0] });
  return <Animated.View style={[{ opacity: v, transform: [{ translateY }] }, style]}>{children}</Animated.View>;
}

/** A dot that breathes, for "live" and "waiting" states; a still dot under reduce motion. */
export function PulseDot({ tone = "brand", size = 10 }: { tone?: "brand" | "live"; size?: number }) {
  const reduce = useReduceMotion();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduce) { v.setValue(1); return; }
    const loop = Animated.loop(
      Animated.timing(v, { toValue: 1, duration: 1400, easing: Easing.out(Easing.ease), useNativeDriver: native }),
    );
    loop.start();
    return () => loop.stop();
  }, [v, reduce]);
  const fill = tone === "live" ? color.live : color.brand;
  const scale = v.interpolate({ inputRange: [0, 1], outputRange: [1, 2.4] });
  const opacity = v.interpolate({ inputRange: [0, 1], outputRange: [0.45, 0] });
  return (
    <View style={{ width: size, height: size }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: size / 2, backgroundColor: fill, opacity, transform: [{ scale }] }]} />
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: fill }} />
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { alignItems: "center", paddingVertical: space.xxxl, paddingHorizontal: space.xxl, gap: space.sm },
  emptyCompact: { paddingVertical: space.xxl },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    // Sunken, not surface: it must show on the grey page as well as on white.
    backgroundColor: color.sunken,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: space.sm,
  },
  emptyBody: { color: color.muted, maxWidth: 300 },
  emptyAction: { alignSelf: "center", marginTop: space.md },
  center: { textAlign: "center" },
  skeletonList: { paddingHorizontal: space.xl, gap: space.lg, paddingTop: space.md },
  skeletonRow: { flexDirection: "row", alignItems: "center", gap: space.md },
  skeletonText: { flex: 1, gap: space.sm },
  banner: { flexDirection: "row", alignItems: "flex-start", gap: space.md, padding: space.md, borderRadius: radius.md },
  bannerTitle: { fontSize: 14, lineHeight: 20, fontWeight: "700" },
});
