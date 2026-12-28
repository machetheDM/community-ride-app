import React, { useCallback, useEffect, useRef, useState } from "react";
import { Animated, Keyboard, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import type { BottomTabBarProps } from "expo-router/js-tabs";
import { color, motion, radius, shadow, space } from "@/constants/theme";
import { easeOut, nativeDriver, useReduceMotion } from "@/components/ui/Motion";

const HEIGHT = 66;
const SIDE = space.lg;
const INNER = space.sm;
const STOP = 54;

/** The room a tab's own content leaves at its end, so the floating bar never covers the last row. */
export function useTabBarSpace(): number {
  const insets = useSafeAreaInsets();
  return HEIGHT + Math.max(insets.bottom, space.lg) + space.xxl;
}

type IconName = React.ComponentProps<typeof Ionicons>["name"];
const ICONS: Record<string, IconName> = {
  index: "home-outline",
  stores: "storefront-outline",
  events: "ticket-outline",
  orders: "bag-handle-outline",
  profile: "person-outline",
  // The driver app's own.
  trips: "ticket-outline",
  earnings: "cash-outline",
  history: "time-outline",
};

/**
 * The tab bar as a stretch of route (the owner's choice, 22 December 2026): each tab is a stop on one
 * line, and the live green stop travels along it to the tab you press.
 *
 * The stop sets off on the press, and the page is asked for one frame later. Started after the page
 * was built, as it was until 26 December 2026, the stop had to share the phone with that work, and a
 * slow phone can skip most of the journey (the likely reason the owner saw no movement).
 */
export function TabBar({ state, descriptors, emitter, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const reduce = useReduceMotion();
  const typing = useKeyboardShown();
  const each = (width - 2 * SIDE - 2 * INNER) / state.routes.length;
  const at = useRef(new Animated.Value(state.index)).current;

  const travel = useCallback((to: number) => {
    if (reduce) { at.setValue(to); return; }
    Animated.timing(at, { toValue: to, duration: motion.slow, easing: easeOut, useNativeDriver: nativeDriver }).start();
  }, [at, reduce]);

  // The tab a press is already taking the stop to, until the page has followed.
  const pressed = useRef<number | null>(null);
  useEffect(() => {
    if (pressed.current !== null) {
      if (pressed.current === state.index) pressed.current = null;
      return;
    }
    travel(state.index); // Reached by a link or the back button, not by a press here.
  }, [state.index, travel]);

  // Over the keyboard it would cover the search box's own results.
  if (typing) return null;

  const last = state.routes.length - 1;
  const translateX = at.interpolate({ inputRange: [0, last], outputRange: [0, each * last] });
  return (
    <View style={[styles.bar, { bottom: Math.max(insets.bottom, space.lg) }]} accessibilityRole="tablist">
      <View style={[styles.road, { left: INNER + each / 2, right: INNER + each / 2 }]} />
      <Animated.View style={[styles.stopBox, { width: each, transform: [{ translateX }] }]} pointerEvents="none">
        <View style={styles.stopRim}><View style={styles.stop} /></View>
      </Animated.View>
      {state.routes.map((route, i) => {
        const focused = state.index === i;
        const label = descriptors[route.key]?.options.title ?? route.name;
        const up = at.interpolate({ inputRange: [i - 1, i, i + 1], outputRange: [0, -13, 0], extrapolate: "clamp" });
        return (
          <Pressable
            key={route.key}
            style={styles.tab}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityState={{ selected: focused }}
            onPress={() => {
              const event = emitter.emit({ type: "tabPress", target: route.key, canPreventDefault: true });
              if (focused || event.defaultPrevented) return;
              pressed.current = i;
              travel(i);
              requestAnimationFrame(() => navigateToTab(route.key));
            }}
            onLongPress={() => emitter.emit({ type: "tabLongPress", target: route.key })}
          >
            <Animated.View style={[styles.icon, focused ? null : styles.iconOff, { transform: [{ translateY: up }] }]}>
              <Ionicons name={ICONS[route.name] ?? "ellipse-outline"} size={focused ? 24 : 22} color={focused ? color.ink : color.canvas} />
            </Animated.View>
            <Text style={[styles.label, focused && styles.labelOn]} numberOfLines={1} maxFontSizeMultiplier={1.2}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function useKeyboardShown(): boolean {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const on = Keyboard.addListener("keyboardDidShow", () => setShown(true));
    const off = Keyboard.addListener("keyboardDidHide", () => setShown(false));
    return () => { on.remove(); off.remove(); };
  }, []);
  return shown;
}

const styles = StyleSheet.create({
  bar: {
    position: "absolute", left: SIDE, right: SIDE, height: HEIGHT, borderRadius: radius.pill,
    backgroundColor: color.deep, flexDirection: "row", paddingHorizontal: INNER, ...shadow.float,
  },
  road: { position: "absolute", top: 24, height: 3, borderRadius: 2, backgroundColor: color.live, opacity: 0.4 },
  stopBox: { position: "absolute", left: INNER, top: -18, alignItems: "center" },
  stopRim: { width: STOP + 14, height: STOP + 14, borderRadius: radius.pill, backgroundColor: color.deep, alignItems: "center", justifyContent: "center" },
  stop: { width: STOP, height: STOP, borderRadius: radius.pill, backgroundColor: color.live },
  tab: { flex: 1, height: HEIGHT, alignItems: "center", paddingTop: 12 },
  icon: { width: 40, height: 28, alignItems: "center", justifyContent: "center" },
  // The bar's own green behind an icon, so the route seems to stop at it.
  iconOff: { backgroundColor: color.deep },
  label: { fontSize: 11.5, lineHeight: 15, fontWeight: "600", color: color.canvas, marginTop: 4 },
  labelOn: { color: color.live },
});
