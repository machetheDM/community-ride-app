import React, { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing, ReduceMotion, cancelAnimation, interpolate, useAnimatedProps, useAnimatedStyle, useReducedMotion,
  useSharedValue, withDelay, withRepeat, withTiming,
} from "react-native-reanimated";
import Svg, { Circle, Path } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { AREA } from "@/constants/brand";
import { color, motion, type } from "@/constants/theme";
import { DeepGround } from "./DeepGround";
import { DoorLight } from "./KMark";
import { GRID, HEAD, HOME, NODE, PIN, ROUTE, ROUTE_LENGTH, SIDE_ROAD, START, STREET, TIP } from "./k-route";
import { homeLanding, welcomeLanding } from "./placement";
import { NameTag } from "./NameTag";
import { Wordmark } from "./Wordmark";

/**
 * The first second: a light travels the logo's route from the person to a home, the home answers
 * and the name rises; then the ground lifts and the logo takes its place on the screen underneath.
 * It starts from exactly what the phone's own splash shows, the whole K (`assets/images/splash.png`),
 * so there is no jump between the two. Until 26 December 2026 both started from the street alone and
 * drew the route on; the phone holds that first picture while it starts, and the owner saw a broken K.
 *
 * It runs while the app loads and barely holds it up: the moment the app is `ready` what is left
 * plays twice as fast (seven times was too quick to see on the owner's phone), and the screen under
 * it already takes touches.
 * Everything runs on the phone's drawing thread (Reanimated), because the other one is busy
 * starting the app. Under reduce motion the finished logo stands still, then fades.
 */
const SIZE = 220;
const INTRO = 1240;
const LIFT = 420;
const RUSH = 2;
/** The light on the route: how long it is, on the logo's grid. */
const GLOW = 90;
const ease = Easing.bezierFn(...motion.ease);
const drawEase = Easing.bezierFn(0.45, 0, 0.2, 1);

/** How far one part of the intro is at `t` milliseconds, 0 to 1. */
function part(t: number, start: number, length: number) {
  "worklet";
  return Math.min(1, Math.max(0, (t - start) / length));
}

const AnimatedPath = Animated.createAnimatedComponent(Path);
const at = (n: number) => (n / GRID) * SIZE;

/** One layer of the logo, on the shared grid. */
const Layer = ({ children }: { children: React.ReactNode }) => (
  <Svg width={SIZE} height={SIZE} viewBox={`0 0 ${GRID} ${GRID}`}>{children}</Svg>
);

export function Splash({ ready, to, tag, onShown, onDone }: {
  /** The app can be used: the session is known, the font is there, the first screen is up. */
  ready: boolean;
  /** The screen underneath, which decides where the ground and the logo land. */
  to: "welcome" | "home" | "other";
  /** A word beside the name: "Driver" in the driver app. */
  tag?: string;
  /** Called once this is drawn, so the phone's own splash can go. */
  onShown: () => void;
  onDone: () => void;
}) {
  const insets = useSafeAreaInsets();
  const still = useReducedMotion();
  const [box, setBox] = useState<{ width: number; height: number } | null>(null);
  const t = useSharedValue(still ? INTRO : 0);
  const lift = useSharedValue(0);
  const fade = useSharedValue(1);
  const pulse = useSharedValue(0);
  const startedAt = useRef(0);
  const done = useRef(onDone);
  done.current = onDone;

  useEffect(() => {
    if (!box) return;
    // One frame later, so this is on the glass before the phone's own splash leaves it.
    const frame = requestAnimationFrame(onShown);
    startedAt.current = Date.now();
    if (!still) {
      t.value = withTiming(INTRO, { duration: INTRO, easing: Easing.linear });
      pulse.value = withRepeat(withTiming(1, { duration: 1100, easing: Easing.out(Easing.ease) }), -1, false);
    }
    return () => cancelAnimationFrame(frame);
  }, [box !== null]);

  useEffect(() => {
    if (!ready || !box) return;
    const finish = () => done.current();
    if (still) {
      fade.value = withTiming(0, { duration: motion.fast, reduceMotion: ReduceMotion.Never }, () => scheduleOnRN(finish));
      const timer = setTimeout(finish, 600);
      return () => clearTimeout(timer);
    }
    const left = Math.max(0, INTRO - (Date.now() - startedAt.current)) / RUSH;
    t.value = withTiming(INTRO, { duration: left, easing: Easing.linear });
    lift.value = withDelay(left, withTiming(1, { duration: LIFT, easing: ease }, () => {
      cancelAnimation(pulse);
      scheduleOnRN(finish);
    }));
    // Whatever happens to the drawing, the splash must never outstay the app.
    const timer = setTimeout(finish, left + LIFT + 900);
    return () => clearTimeout(timer);
  }, [ready, box !== null, still]);

  const height = box?.height ?? 0;
  const width = box?.width ?? 0;
  const landing = to === "home" ? homeLanding(insets.top) : welcomeLanding(height, insets.top, insets.bottom);
  const dip = to === "other" ? 142 : landing.dip;
  // Below the glass, road and all: the edge of the road is wider than the curve it follows.
  const groundEdge = height + 40;
  // Away altogether when the screen underneath has no ground of its own.
  const rise = to === "other" ? groundEdge + dip : groundEdge - landing.edge;
  const home = { x: (width - SIZE) / 2, y: (height - SIZE) / 2 };
  const move = to === "other"
    ? { x: 0, y: -height, scale: 1 }
    : { x: landing.mark.x - home.x, y: landing.mark.y - home.y, scale: landing.mark.size / SIZE };

  const all = useAnimatedStyle(() => ({ opacity: fade.value }));
  const ground = useAnimatedStyle(() => ({
    opacity: interpolate(lift.value, [0, 0.8, 1], [1, 1, 0]),
    transform: [{ translateY: -rise * lift.value }],
  }), [rise]);
  const mark = useAnimatedStyle(() => ({
    transform: [
      { translateX: move.x * lift.value },
      { translateY: move.y * lift.value },
      { scale: 1 + (move.scale - 1) * lift.value },
    ],
  }), [move.x, move.y, move.scale]);
  // Off the start of the route at first, and off its end when it has arrived.
  const light = useAnimatedProps(() => ({ strokeDashoffset: GLOW + 12 - (ROUTE_LENGTH + GLOW + 24) * drawEase(part(t.value, 120, 620)) }));
  const ring = useAnimatedStyle(() => ({
    opacity: interpolate(pulse.value, [0, 0.35, 1], [0, 0.8, 0]) * (1 - lift.value),
    transform: [{ scale: 0.5 + pulse.value * 0.9 }],
  }));
  const pin = useAnimatedStyle(() => ({ transform: [{ scale: interpolate(part(t.value, 600, 340), [0, 0.5, 1], [1, 1.1, 1]) }] }));
  const house = useAnimatedStyle(() => ({ transform: [{ scale: interpolate(part(t.value, 680, 340), [0, 0.5, 1], [1, 1.18, 1]) }] }));
  const name = useAnimatedStyle(() => ({ transform: [{ translateY: 66 * (1 - ease(part(t.value, 700, 420))) }] }));
  const area = useAnimatedStyle(() => ({ opacity: part(t.value, 1000, 240) }));
  const words = useAnimatedStyle(() => ({ opacity: interpolate(lift.value, [0, 0.35], [1, 0], "clamp"), transform: [{ translateY: -50 * lift.value }] }));

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, box ? null : { backgroundColor: color.deep }, all]}
      pointerEvents="none"
      onLayout={(e) => {
        const { width: w, height: h } = e.nativeEvent.layout;
        setBox((was) => (was && was.width === w && was.height === h ? was : { width: w, height: h }));
      }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      testID="splash"
    >
      {box ? (
        <>
          <Animated.View style={[StyleSheet.absoluteFill, ground]}>
            <DeepGround width={width} edge={groundEdge} dip={dip} road />
          </Animated.View>

          <Animated.View style={[styles.words, { top: home.y + SIZE + 6 }, words]}>
            <View style={styles.clip}>
              <Animated.View style={[styles.name, name]}><Wordmark height={44} />{tag ? <NameTag text={tag} /> : null}</Animated.View>
            </View>
            <Animated.View style={area}><Text style={styles.area}>{AREA}</Text></Animated.View>
          </Animated.View>

          <Animated.View style={[styles.mark, { left: home.x, top: home.y }, mark]}>
            <Animated.View style={[StyleSheet.absoluteFill, { transformOrigin: [at(START.x), at(START.y), 0] }, ring]}>
              <Layer>
                <Circle cx={START.x} cy={START.y} r={128} stroke={color.live} strokeWidth={12} fill="none" />
              </Layer>
            </Animated.View>
            <View style={StyleSheet.absoluteFill}>
              <Layer>
                <Path d={STREET} stroke={color.canvas} strokeWidth={112} strokeLinecap="round" />
                <Path d={SIDE_ROAD} stroke={color.canvas} strokeWidth={112} />
                <Path d={ROUTE} fill="none" stroke={color.deep} strokeWidth={152} strokeLinecap="round" strokeLinejoin="round" />
                <Path d={ROUTE} fill="none" stroke={color.live} strokeWidth={112} strokeLinecap="round" strokeLinejoin="round" />
                <Path d={ROUTE} fill="none" stroke={color.brandStrong} strokeWidth={16} strokeLinejoin="round" />
                <Circle cx={NODE.x} cy={NODE.y} r={20} fill={color.brandStrong} />
                {still ? null : (
                  <AnimatedPath d={ROUTE} fill="none" stroke={color.canvas} strokeWidth={36} strokeLinejoin="round" strokeDasharray={[GLOW, 2 * ROUTE_LENGTH]} animatedProps={light} />
                )}
                <Circle cx={START.x} cy={START.y} r={34} fill={color.deep} />
                <Circle cx={START.x} cy={START.y} r={15} fill={color.canvas} />
              </Layer>
            </View>
            <Animated.View style={[StyleSheet.absoluteFill, { transformOrigin: [at(TIP.x), at(TIP.y), 0] }, pin]}>
              <Layer>
                <Path d={PIN} fill={color.live} stroke={color.live} strokeWidth={16} strokeLinejoin="round" />
                <Circle cx={HEAD.x} cy={HEAD.y} r={110} fill={color.deep} />
              </Layer>
            </Animated.View>
            <Animated.View style={[StyleSheet.absoluteFill, { transformOrigin: [at(HEAD.x), at(HEAD.y), 0] }, house]}>
              <Layer>
                <Path d={HOME} fill={color.canvas} stroke={color.canvas} strokeWidth={10} strokeLinejoin="round" />
              </Layer>
              <View style={StyleSheet.absoluteFill}><DoorLight /></View>
            </Animated.View>
          </Animated.View>
        </>
      ) : null}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  mark: { position: "absolute", width: SIZE, height: SIZE, transformOrigin: "top left" },
  words: { position: "absolute", left: 0, right: 0, alignItems: "center", gap: 8 },
  clip: { overflow: "hidden", paddingVertical: 4 },
  name: { flexDirection: "row", alignItems: "center", gap: 10 },
  area: { ...type.bodyStrong, color: color.canvas },
});
