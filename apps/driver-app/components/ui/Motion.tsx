import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo, Animated, Easing, Image, Platform, Pressable, StyleSheet, Text, View,
  type NativeScrollEvent, type NativeSyntheticEvent, type PressableProps, type StyleProp, type TextProps, type TextStyle, type ViewStyle, type ViewInstance,
} from "react-native";
import { BlurView } from "expo-blur";
import { color, motion } from "@/constants/theme";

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

const AnimatedBlur = Animated.createAnimatedComponent(BlurView);

/**
 * Content coming into focus (round 3, the booking reference's dissolve): it starts behind a
 * blur that fades away while the content settles from 2% larger. The blur is removed once
 * clear. Under reduce motion it is simply there.
 */
export function FocusIn({ children, style }: EnterProps) {
  const reduce = useReduceMotion();
  const v = useRef(new Animated.Value(reduce ? 1 : 0)).current;
  const [clear, setClear] = useState(reduce);
  useEffect(() => {
    if (reduce) { v.setValue(1); setClear(true); return; }
    const a = Animated.timing(v, { toValue: 1, duration: motion.slow + 160, easing: easeOut, useNativeDriver: nativeDriver });
    a.start(({ finished }) => { if (finished) setClear(true); });
    return () => a.stop();
  }, [v, reduce]);
  const opacity = v.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.25, 0.85, 1] });
  const scale = v.interpolate({ inputRange: [0, 1], outputRange: [1.02, 1] });
  const veil = v.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
  return (
    <Animated.View style={[{ opacity, transform: [{ scale }] }, style]}>
      {children}
      {clear ? null : (
        <AnimatedBlur pointerEvents="none" intensity={35} tint="light" style={[StyleSheet.absoluteFill, { opacity: veil }]} />
      )}
    </Animated.View>
  );
}

/**
 * Swaps one step of a flow for the next (where to, then which vehicle, then confirm): when
 * `step` changes, the new step comes into focus as the old one is gone (`FocusIn`).
 */
export function StepSwap({ step, children, style }: EnterProps & { step: string | number }) {
  return <FocusIn key={String(step)} style={style}>{children}</FocusIn>;
}

/**
 * Something that changes in place slides in from the side: the chosen vehicle's picture when
 * the choice changes. Keyed by `value`; under reduce motion it swaps without moving.
 */
export function SlideIn({ value, children, style }: EnterProps & { value: string | number }) {
  return <SlideInOnce key={String(value)} style={style}>{children}</SlideInOnce>;
}

function SlideInOnce({ children, style }: EnterProps) {
  const reduce = useReduceMotion();
  const v = useRef(new Animated.Value(reduce ? 1 : 0)).current;
  useEffect(() => {
    if (reduce) { v.setValue(1); return; }
    const a = Animated.spring(v, { toValue: 1, ...motion.spring, useNativeDriver: nativeDriver });
    a.start();
    return () => a.stop();
  }, [v, reduce]);
  const translateX = v.interpolate({ inputRange: [0, 1], outputRange: [48, 0] });
  return <Animated.View style={[{ opacity: v, transform: [{ translateX }] }, style]}>{children}</Animated.View>;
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
export function PressScale({ children, style, containerStyle, disabled, onPressIn, onPressOut, ...rest }: Omit<PressableProps, "style" | "children"> & {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  /** How the pressable sits in its parent, such as `flex: 1` in a row. */
  containerStyle?: StyleProp<ViewStyle>;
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
      style={containerStyle}
      disabled={disabled}
      onPressIn={(e) => { to(0.98); onPressIn?.(e); }}
      onPressOut={(e) => { to(1); onPressOut?.(e); }}
    >
      <Animated.View style={[style, { transform: [{ scale }] }]}>{children}</Animated.View>
    </Pressable>
  );
}

/**
 * A number that rolls the way it changes: up from below for more, down from above for less
 * (160 ms). The new number is there at once for a screen reader and for a tap; only its place moves.
 */
export function RollNumber({ value, children, style, ...rest }: Omit<TextProps, "style" | "children"> & {
  /** What the direction is worked out from. */
  value: number;
  /** The text shown; the value itself when left out. */
  children?: React.ReactNode;
  style?: StyleProp<TextStyle>;
}) {
  const reduce = useReduceMotion();
  const was = useRef(value);
  const offset = useRef(new Animated.Value(0)).current;
  useLayoutEffect(() => {
    if (was.current === value) return;
    const from = value > was.current ? 1 : -1;
    was.current = value;
    if (reduce) { offset.setValue(0); return; }
    offset.setValue(from);
    const a = Animated.timing(offset, { toValue: 0, duration: 160, easing: easeOut, useNativeDriver: nativeDriver });
    a.start();
    return () => { a.stop(); offset.setValue(0); };
  }, [value, offset, reduce]);
  const translateY = offset.interpolate({ inputRange: [-1, 1], outputRange: [-12, 12] });
  const opacity = offset.interpolate({ inputRange: [-1, 0, 1], outputRange: [0, 1, 0] });
  return (
    <Animated.View style={{ opacity, transform: [{ translateY }] }}>
      <Text {...rest} style={style}>{children ?? value}</Text>
    </Animated.View>
  );
}

/** Its child swells for a moment when `value` changes: the basket's count as something lands in it. */
export function Bump({ value, children, style }: EnterProps & { value: number | string }) {
  const reduce = useReduceMotion();
  const first = useRef(true);
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    if (reduce) return;
    v.setValue(0);
    const a = Animated.timing(v, { toValue: 1, duration: motion.slow, easing: easeOut, useNativeDriver: nativeDriver });
    a.start();
    return () => a.stop();
  }, [value, v, reduce]);
  const scale = v.interpolate({ inputRange: [0, 0.4, 1], outputRange: [1, 1.24, 1] });
  return <Animated.View style={[{ transform: [{ scale }] }, style]}>{children}</Animated.View>;
}

/**
 * A stretch of route that fills when it is reached: the bars of a trip's progress and the line
 * between an order's stops. It is already full when the screen opens on a step that is done;
 * only a change while you watch moves.
 */
export function RouteFill({ on, vertical, fill = color.live, style }: {
  on: boolean;
  vertical?: boolean;
  fill?: string;
  /** The track: its size and its empty colour. */
  style?: StyleProp<ViewStyle>;
}) {
  const reduce = useReduceMotion();
  const v = useRef(new Animated.Value(on ? 1 : 0)).current;
  useEffect(() => {
    if (reduce) { v.setValue(on ? 1 : 0); return; }
    const a = Animated.timing(v, { toValue: on ? 1 : 0, duration: motion.slow, easing: easeOut, useNativeDriver: nativeDriver });
    a.start();
    return () => a.stop();
  }, [on, v, reduce]);
  return (
    <View style={[style, { overflow: "hidden" }]}>
      <Animated.View
        style={[StyleSheet.absoluteFill, {
          backgroundColor: fill,
          transformOrigin: vertical ? "top" : "left",
          transform: [vertical ? { scaleY: v } : { scaleX: v }],
        }]}
      />
    </View>
  );
}

/**
 * A stop running along a stretch of route, for as long as something is being looked for or
 * fetched: a driver, fresh stores. Under reduce motion the stop stands in the middle.
 */
export function RouteRunner({ width = 120, track = color.brand, style }: { width?: number; track?: string; style?: StyleProp<ViewStyle> }) {
  const reduce = useReduceMotion();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduce) { v.setValue(0.5); return; }
    v.setValue(0);
    const loop = Animated.loop(
      Animated.timing(v, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.ease), useNativeDriver: nativeDriver }),
    );
    loop.start();
    return () => loop.stop();
  }, [v, reduce]);
  const dot = 12;
  const translateX = v.interpolate({ inputRange: [0, 1], outputRange: [0, width - dot] });
  const opacity = v.interpolate({ inputRange: [0, 0.12, 0.88, 1], outputRange: [0, 1, 1, 0] });
  return (
    <View style={[{ width, height: dot, justifyContent: "center" }, style]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={{ height: 4, borderRadius: 2, backgroundColor: track }} />
      <Animated.View
        style={{
          position: "absolute", width: dot, height: dot, borderRadius: dot / 2,
          backgroundColor: color.live, opacity, transform: [{ translateX }],
        }}
      />
    </View>
  );
}

/**
 * A row that scrolls up with the page and then stays at the top (a store's kinds of food): it
 * rests at `rest`, stops at `stop`, and on its way up moves `shift` to the right, clear of a
 * floating back button before it reaches the button's height (which must be less than `shift`). Put `onScroll` on an Animated list, `row` on the row drawn over it and
 * `ground` on what stands behind the row once it has stopped. It follows the finger and nothing
 * else, so reduce motion has nothing to stop.
 */
export function useStay(rest: number, stop: number, shift: number) {
  const y = useRef(new Animated.Value(0)).current;
  const at = useRef(0);
  const onScroll = useMemo(
    () => Animated.event([{ nativeEvent: { contentOffset: { y } } }], {
      useNativeDriver: nativeDriver,
      listener: (e: NativeSyntheticEvent<NativeScrollEvent>) => { at.current = e.nativeEvent.contentOffset.y; },
    }),
    [y],
  );
  const way = Math.max(rest - stop, 2 * shift + 1);
  const styles = useMemo(() => ({
    row: {
      transform: [
        { translateY: y.interpolate({ inputRange: [0, way], outputRange: [stop + way, stop], extrapolateRight: "clamp" }) },
        { translateX: y.interpolate({ inputRange: [way - 2 * shift, way - shift], outputRange: [0, shift], extrapolate: "clamp" }) },
      ],
    },
    ground: { opacity: y.interpolate({ inputRange: [way - 16, way], outputRange: [0, 1], extrapolate: "clamp" }) },
  }), [y, way, stop, shift]);
  /** Whether the page is scrolled past the place where the row stops, and how far that is. */
  return { ...styles, onScroll, way, stopped: () => at.current > way };
}

/** A place on the screen, in points from its top left corner. */
export interface Place {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Where a view is on the screen now, or null when it is not laid out. Answers in a frame or two. */
export function placeOf(view: ViewInstance | null): Promise<Place | null> {
  return new Promise((resolve) => {
    if (!view) { resolve(null); return; }
    // A view that has gone never answers; a tap must not wait for it.
    const giveUp = setTimeout(() => resolve(null), 80);
    view.measureInWindow((x, y, width, height) => {
      clearTimeout(giveUp);
      resolve(width > 0 && height > 0 ? { x, y, width, height } : null);
    });
  });
}

/**
 * A card opening into its page (`motion.travel`): the page's picture starts where the card's
 * picture is and grows into place while the rest of the page rises under it. Put `picture` on a
 * view at the page's top left, `size` wide and high; `rest` on what rises; `cover` on the page's
 * ground. `close` runs it backwards and calls `done`, at once under reduce motion or with no `from`.
 */
export function useTravel(from: Place | null, pageWidth: number) {
  const reduce = useReduceMotion();
  const still = reduce || !from;
  const v = useRef(new Animated.Value(still ? 1 : 0)).current;
  const closing = useRef(false);
  useEffect(() => {
    if (still) { v.setValue(1); return; }
    const a = Animated.timing(v, { toValue: 1, duration: motion.travel, easing: easeOut, useNativeDriver: nativeDriver });
    a.start();
    return () => a.stop();
  }, [v, still]);
  const close = useCallback((done: () => void) => {
    if (closing.current) return;
    closing.current = true;
    if (still) { done(); return; }
    Animated.timing(v, { toValue: 0, duration: motion.slow, easing: easeOut, useNativeDriver: nativeDriver }).start(() => done());
  }, [v, still]);
  const styles = useMemo(() => {
    const at = from ?? { x: 0, y: 0, width: pageWidth, height: pageWidth };
    const to = (a: number, b: number) => v.interpolate({ inputRange: [0, 1], outputRange: [a, b] });
    return {
      picture: {
        transformOrigin: "top left",
        transform: [{ translateX: to(at.x, 0) }, { translateY: to(at.y, 0) }, { scale: to(at.width / Math.max(pageWidth, 1), 1) }],
      },
      rest: { opacity: v.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0, 0, 1] }), transform: [{ translateY: to(70, 0) }] },
      cover: { opacity: v.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0, 1, 1] }) },
    };
  }, [from, pageWidth, v]);
  return { ...styles, close };
}

interface Flight { key: number; from: Place; to: Place; uri: string | null }
const FLY = 58;

/**
 * Something added flies to the basket (`motion.fly`): a small round copy of its picture rises a
 * little and drops onto the count. The basket has already counted it, so nothing waits for the
 * flight. Render `layer` last on the screen; it never takes a touch. Under reduce motion nothing flies.
 */
export function useFly() {
  const reduce = useReduceMotion();
  const [flights, setFlights] = useState<Flight[]>([]);
  const next = useRef(0);
  const fly = useCallback(async (from: ViewInstance | null, to: ViewInstance | null, uri: string | null) => {
    if (reduce) return;
    const [a, b] = await Promise.all([placeOf(from), placeOf(to)]);
    if (!a || !b) return;
    // Three at once at most: ten quick taps on a cheap phone must not become ten pictures.
    setFlights((list) => [...list.slice(-2), { key: next.current++, from: a, to: b, uri }]);
  }, [reduce]);
  const layer = (
    <View style={StyleSheet.absoluteFill} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {flights.map((f) => (
        <Flyer key={f.key} flight={f} onDone={() => setFlights((list) => list.filter((x) => x.key !== f.key))} />
      ))}
    </View>
  );
  return { fly, layer };
}

function Flyer({ flight, onDone }: { flight: Flight; onDone: () => void }) {
  const v = useRef(new Animated.Value(0)).current;
  const done = useRef(onDone);
  done.current = onDone;
  const { x, y } = useMemo(() => {
    const mid = (p: Place) => ({ x: p.x + p.width / 2 - FLY / 2, y: p.y + p.height / 2 - FLY / 2 });
    const a = mid(flight.from);
    const b = mid(flight.to);
    // A thrown arc, as points: the native driver takes no easing inside an interpolation.
    const top = Math.min(a.y, b.y) - 60;
    const steps = Array.from({ length: 9 }, (_, i) => i / 8);
    const arc = steps.map((t) => (1 - t) ** 2 * a.y + 2 * t * (1 - t) * top + t * t * b.y);
    return {
      x: v.interpolate({ inputRange: [0, 1], outputRange: [a.x, b.x] }),
      y: v.interpolate({ inputRange: steps, outputRange: arc }),
    };
  }, [flight, v]);
  useEffect(() => {
    const a = Animated.timing(v, { toValue: 1, duration: motion.fly, easing: Easing.linear, useNativeDriver: nativeDriver });
    a.start(() => done.current());
    return () => a.stop();
  }, [v]);
  const scale = v.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0.5, 1.05, 0.35] });
  return (
    <Animated.View style={[flyStyles.dot, { transform: [{ translateX: x }, { translateY: y }, { scale }] }]}>
      {flight.uri ? <Image source={{ uri: flight.uri }} style={flyStyles.picture} /> : null}
    </Animated.View>
  );
}

const flyStyles = StyleSheet.create({
  dot: {
    position: "absolute", left: 0, top: 0, width: FLY, height: FLY, borderRadius: FLY / 2, overflow: "hidden",
    backgroundColor: color.brand, borderWidth: 3, borderColor: color.live,
  },
  picture: { width: "100%", height: "100%" },
});
