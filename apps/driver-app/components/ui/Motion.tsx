import React, { useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo, Animated, Easing, Platform, Pressable,
  type PressableProps, type StyleProp, type ViewStyle,
} from "react-native";
import { motion } from "@/constants/theme";

/**
 * Motion helpers (docs/ui/round-2-direction.md). React Native's own Animated, on the native
 * driver, so they run the same in Expo Go and the web preview. Every one of them shows its
 * end state at once when "reduce motion" is on (iOS Reduce Motion, Android "Remove
 * animations", prefers-reduced-motion in a browser).
 */

/** The browser has no native animation driver; asking for it there only logs a warning. */
export const nativeDriver = Platform.OS !== "web";

/** The one curve: fast out, gentle in. */
export const easeOut = Easing.bezier(...motion.ease);

// The setting, once known, for components that mount later: they start in the right state
// instead of animating for a frame before the answer arrives.
let reduceKnown: boolean | null = null;
AccessibilityInfo.isReduceMotionEnabled?.()
  .then((on) => { reduceKnown = on; })
  .catch(() => {});

/** True while the person has asked their phone (or browser) for less motion. */
export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(reduceKnown ?? false);
  useEffect(() => {
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((on) => { reduceKnown = on; if (live) setReduce(on); })
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.("reduceMotionChanged", (on: boolean) => {
      reduceKnown = on;
      setReduce(on);
    });
    return () => { live = false; sub?.remove(); };
  }, []);
  return reduce;
}

interface EnterProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

/**
 * One block of a new screen or step: fades in and rises 12 points, `index` places it in
 * the order (40 ms apart), so a step's cards arrive top to bottom.
 */
export function Rise({ children, index = 0, style }: EnterProps & { index?: number }) {
  const reduce = useReduceMotion();
  const v = useRef(new Animated.Value(reduce ? 1 : 0)).current;
  useEffect(() => {
    if (reduce) { v.setValue(1); return; }
    const a = Animated.timing(v, {
      toValue: 1, duration: motion.slow, delay: index * motion.stagger, easing: easeOut, useNativeDriver: nativeDriver,
    });
    a.start();
    return () => a.stop();
  }, [v, index, reduce]);
  const translateY = v.interpolate({ inputRange: [0, 1], outputRange: [12, 0] });
  return <Animated.View style={[{ opacity: v, transform: [{ translateY }] }, style]}>{children}</Animated.View>;
}

/**
 * Swaps one step of a flow for the next (where to, then which vehicle, then confirm): when
 * `step` changes, the new step's content rises in. Wrap each block in `Rise` with an index
 * for the cascade.
 */
export function StepSwap({ step, children, style }: EnterProps & { step: string | number }) {
  return <Rise key={String(step)} style={style}>{children}</Rise>;
}

/**
 * A card that slides up from below on a spring and stays (the live trip over the map).
 * `visible` false slides it back down; it is not removed, so its contents keep their state.
 */
export function SlideUp({ children, visible = true, distance = 80, style }: EnterProps & { visible?: boolean; distance?: number }) {
  const reduce = useReduceMotion();
  const v = useRef(new Animated.Value(reduce && visible ? 1 : 0)).current;
  useEffect(() => {
    const to = visible ? 1 : 0;
    if (reduce) { v.setValue(to); return; }
    const a = Animated.spring(v, { toValue: to, ...motion.spring, useNativeDriver: nativeDriver });
    a.start();
    return () => a.stop();
  }, [v, visible, reduce]);
  const translateY = v.interpolate({ inputRange: [0, 1], outputRange: [distance, 0] });
  return (
    <Animated.View
      pointerEvents={visible ? "auto" : "none"}
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? "auto" : "no-hide-descendants"}
      style={[{ opacity: v, transform: [{ translateY }] }, style]}
    >
      {children}
    </Animated.View>
  );
}

/**
 * A pressable card or row that gives a little under a finger (scale 0.98) and springs back.
 * Takes Pressable's props; `style` is the card's own style.
 */
export function PressScale({ children, style, disabled, onPressIn, onPressOut, ...rest }: Omit<PressableProps, "style" | "children"> & {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const reduce = useReduceMotion();
  const scale = useRef(new Animated.Value(1)).current;
  const to = (value: number) => {
    if (reduce) return;
    Animated.spring(scale, { toValue: value, ...motion.spring, useNativeDriver: nativeDriver }).start();
  };
  return (
    <Pressable
      {...rest}
      disabled={disabled}
      onPressIn={(e) => { to(0.98); onPressIn?.(e); }}
      onPressOut={(e) => { to(1); onPressOut?.(e); }}
    >
      <Animated.View style={[style, { transform: [{ scale }] }]}>{children}</Animated.View>
    </Pressable>
  );
}
