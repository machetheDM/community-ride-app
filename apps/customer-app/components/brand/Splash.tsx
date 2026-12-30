import React, { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";
import Animated, {
  Easing, ReduceMotion, interpolate, useAnimatedStyle, useDerivedValue, useFrameCallback, useReducedMotion, useSharedValue, withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";
import { AREA } from "@/constants/brand";
import { color, motion, type } from "@/constants/theme";
import { DeepGround } from "./DeepGround";
import { DoorLight, HOME_BOX, HomeShape } from "./KMark";
import { GRID, HEAD, NODE, START, TIP } from "./k-route";
import { homeLanding, welcomeLanding } from "./placement";
import { NameTag } from "./NameTag";
import { Wordmark } from "./Wordmark";

/**
 * The opening (the owner's request, 29 December 2026: "the logo should appear dramatic when the app
 * opens before it transitions to the top left"). It starts from exactly what the phone's own splash
 * shows, the whole K (`assets/images/splash.png`), so there is no jump between the two:
 *
 * 1. the K folds away along its own route and the view dives to where the person stands;
 * 2. a light rides the route through the streets, and the view rides with it;
 * 3. the pin bursts open at the end, the view pulls back on the whole K, its door light comes on
 *    and the name rises;
 * 4. the ground lifts and the logo takes its place on the screen underneath.
 *
 * It plays in full, once, when the app starts, and a tap hurries it. Until 29 December 2026 it was a
 * small light on a finished logo, at twice the speed once the app was ready, partly under Android's
 * own 400 ms fade: on the owner's phone nothing was seen to move.
 *
 * The clock is our own (`useFrameCallback`), and a late frame counts for `LATE` at most: a phone that is
 * busy starting the app shows the opening later or slower, but never skips it. Every moving part is a plain view, which the
 * phone's graphics chip can enlarge without a new drawing. Under reduce motion the finished logo
 * stands still, then fades.
 */
const SIZE = 220;
const INTRO = motion.splash;
const LIFT = 460;
/** The longest one frame may count, in milliseconds. */
const LATE = 40;
/** How much faster it runs after a tap. */
const HURRY = 4;
/** If the app is not ready by then, the opening plays while it goes on loading. */
const PATIENCE = 900;

const S = SIZE / GRID;
/** The bend in the route, and its two straight pieces. */
const BEND = { x: 448, y: 520 };
const FIRST = Math.hypot(START.x - BEND.x, START.y - BEND.y);
const SECOND = Math.hypot(560 - BEND.x, 408 - BEND.y);
const LONG = FIRST + SECOND;
const FOLD = 600;
const BURST = 1300;
const ZOOM = 2.5;

const glide = Easing.bezierFn(0.45, 0, 0.2, 1);
const ease = Easing.bezierFn(...motion.ease);

/** How far one part of the opening is at `t` milliseconds, 0 to 1. */
function part(t: number, start: number, length: number) {
  "worklet";
  return Math.min(1, Math.max(0, (t - start) / length));
}

/** Arrives a little too far and settles back. */
function spring(x: number) {
  "worklet";
  const y = x - 1;
  return 1 + 2.9 * y * y * y + 1.9 * y * y;
}

/** How much of the route is drawn: all, then none, then all again behind the light. */
function drawn(t: number) {
  "worklet";
  return t < FOLD ? 1 - glide(part(t, 270, 310)) : glide(part(t, FOLD + 20, 700));
}

/** A straight piece on the logo's grid, as a turned bar. */
function bar(x1: number, y1: number, x2: number, y2: number, wide: number): ViewStyle {
  const long = Math.hypot(x2 - x1, y2 - y1) + wide;
  return {
    position: "absolute", width: long * S, height: wide * S, borderRadius: (wide * S) / 2,
    left: ((x1 + x2 - long) / 2) * S, top: ((y1 + y2 - wide) / 2) * S,
    transform: [{ rotate: `${Math.atan2(y2 - y1, x2 - x1)}rad` }],
  };
}

const disc = (x: number, y: number, r: number): ViewStyle => ({
  position: "absolute", left: (x - r) * S, top: (y - r) * S, width: 2 * r * S, height: 2 * r * S, borderRadius: r * S,
});

/** The streets of the town around the logo, seen only while the view is down among them; their ends never are. */
const TOWN = [
  bar(-400, -1200, -400, 2400, 60), bar(1010, -1200, 1010, 2400, 60), bar(288, 824, 288, 2400, 60), bar(288, 200, 288, -1200, 60),
  bar(-1200, 1400, 1200, -1000, 60), bar(-900, 1700, 1900, -1100, 60), bar(-700, 2300, 2300, -700, 60), bar(0, 2200, 2200, 0, 60),
];

/** One layer of one piece of the route, sliding out of its own start. */
function Piece({ from, to, wide, fill, shown }: { from: { x: number; y: number }; to: { x: number; y: number }; wide: number; fill: string; shown: SharedValue<number> }) {
  const place = bar(from.x, from.y, to.x, to.y, wide);
  const long = place.width as number;
  const slide = useAnimatedStyle(() => ({ opacity: shown.value > 0.001 ? 1 : 0, transform: [{ translateX: -(long - wide * S) * (1 - shown.value) }] }));
  return (
    <View style={[place, styles.clip]}>
      <Animated.View style={[StyleSheet.absoluteFill, { borderRadius: (wide * S) / 2, backgroundColor: fill }, slide]} />
    </View>
  );
}

export function Splash({ ready, to, tag, onShown, onLift, onDone }: {
  /** The app can be used: the session is known, the font is there, the first screen is up. */
  ready: boolean;
  /** The screen underneath, which decides where the ground and the logo land. */
  to: "welcome" | "home" | "other";
  /** A word beside the name: "Driver" in the driver app. */
  tag?: string;
  /** Called once this is drawn, so the phone's own splash can go. */
  onShown: () => void;
  /** The ground starts to leave: the screen underneath may make its own entrance. */
  onLift: () => void;
  onDone: () => void;
}) {
  const insets = useSafeAreaInsets();
  const still = useReducedMotion();
  const [box, setBox] = useState<{ width: number; height: number } | null>(null);
  const t = useSharedValue(still ? INTRO : 0);
  const leaving = useSharedValue(0);
  const fade = useSharedValue(1);
  const playing = useSharedValue(false);
  const mayLeave = useSharedValue(false);
  const rate = useSharedValue(1);
  const told = useSharedValue(0);
  // Once it lifts, the screen underneath takes the touches.
  const [off, setOff] = useState(false);
  const calls = useRef({ onLift, onDone });
  calls.current = { onLift, onDone };
  // Each once, whether the clock or the safety timer gets there first.
  const [{ lifted, finished }] = useState(() => {
    const sent = { lift: false, done: false };
    const lift = () => { if (!sent.lift) { sent.lift = true; setOff(true); calls.current.onLift(); } };
    return { lifted: lift, finished: () => { lift(); if (!sent.done) { sent.done = true; calls.current.onDone(); } } };
  });

  useFrameCallback((frame) => {
    if (!playing.value) return;
    const step = Math.min(frame.timeSincePreviousFrame ?? 0, LATE) * rate.value;
    if (t.value < INTRO) { t.value = Math.min(INTRO, t.value + step); return; }
    if (!mayLeave.value || leaving.value >= 1) return;
    if (told.value === 0) { told.value = 1; scheduleOnRN(lifted); }
    leaving.value = Math.min(1, leaving.value + step / LIFT);
    if (leaving.value >= 1 && told.value === 1) { told.value = 2; scheduleOnRN(finished); }
  }, !still);

  useEffect(() => {
    if (!box) return;
    // One frame later, so this is on the glass before the phone's own splash leaves it.
    const frame = requestAnimationFrame(onShown);
    const timer = setTimeout(() => { playing.value = true; }, PATIENCE);
    return () => { cancelAnimationFrame(frame); clearTimeout(timer); };
  }, [box !== null]);

  useEffect(() => {
    if (!ready || !box) return;
    if (still) {
      lifted();
      fade.value = withTiming(0, { duration: motion.fast, reduceMotion: ReduceMotion.Never }, () => scheduleOnRN(finished));
      const timer = setTimeout(finished, 600);
      return () => clearTimeout(timer);
    }
    mayLeave.value = true;
    playing.value = true;
    // Whatever happens to the drawing, the splash must never outstay the app.
    const timer = setTimeout(finished, 2 * (INTRO + LIFT) + 1000);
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
  /** A ring that leaves the pin and passes the corners of the screen. */
  const reach = (2 * Math.hypot(width, height)) / (2 * HEAD_RING * S);

  const lift = useDerivedValue(() => ease(leaving.value));
  const route = useDerivedValue(() => drawn(t.value) * LONG);
  const first = useDerivedValue(() => Math.min(1, route.value / FIRST));
  const second = useDerivedValue(() => Math.max(0, (route.value - FIRST) / SECOND));

  const all = useAnimatedStyle(() => ({ opacity: fade.value }));
  const ground = useAnimatedStyle(() => ({
    // Late, or the logo already waiting underneath shows beside the one arriving.
    opacity: interpolate(lift.value, [0, 0.96, 1], [1, 1, 0]),
    transform: [{ translateY: -rise * lift.value }],
  }), [rise]);
  const mark = useAnimatedStyle(() => ({
    transform: [
      { translateX: move.x * lift.value },
      { translateY: move.y * lift.value },
      { scale: 1 + (move.scale - 1) * lift.value },
    ],
  }), [move.x, move.y, move.scale]);
  // The view: down to the light and along with it, then back until the whole K stands in the middle.
  const view = useAnimatedStyle(() => {
    const down = glide(part(t.value, 140, 460)) * (1 - glide(part(t.value, BURST - 40, 520)));
    const settle = Math.sin(Math.PI * part(t.value, BURST + 340, 420)) * 0.05;
    const zoom = 1 + (ZOOM - 1) * down + settle;
    const r = route.value;
    const fx = (r < FIRST ? START.x + (BEND.x - START.x) * (r / FIRST) : BEND.x + (HEAD.x - BEND.x) * ((r - FIRST) / SECOND)) * S;
    const fy = (r < FIRST ? START.y + (BEND.y - START.y) * (r / FIRST) : BEND.y + (HEAD.y - BEND.y) * ((r - FIRST) / SECOND)) * S;
    // What the view looks at: the middle of the logo when it is far, the light when it is near.
    const lx = SIZE / 2 + (fx - SIZE / 2) * down;
    const ly = SIZE / 2 + (fy - SIZE / 2) * down;
    return { transform: [{ translateX: SIZE / 2 - lx * zoom }, { translateY: SIZE / 2 - ly * zoom }, { scale: zoom }] };
  });
  const town = useAnimatedStyle(() => ({ opacity: 0.55 * part(t.value, 260, 300) * (1 - part(t.value, BURST, 380)) }));
  /** The stop half way along the first piece. */
  const node = useAnimatedStyle(() => ({ opacity: route.value > FIRST / 2 ? 1 : 0 }));
  const light = useAnimatedStyle(() => {
    const r = route.value;
    const x = r < FIRST ? START.x + (BEND.x - START.x) * (r / FIRST) : BEND.x + (TIP.x + 28 - BEND.x) * ((r - FIRST) / SECOND);
    const y = r < FIRST ? START.y + (BEND.y - START.y) * (r / FIRST) : BEND.y + (TIP.y - 28 - BEND.y) * ((r - FIRST) / SECOND);
    return {
      opacity: part(t.value, FOLD - 160, 120) * (1 - part(t.value, BURST, 100)),
      transform: [{ translateX: x * S }, { translateY: y * S }],
    };
  });
  const here = useAnimatedStyle(() => {
    const p = part(t.value, FOLD - 180, 520);
    return { opacity: p > 0 ? 0.9 * (1 - p) : 0, transform: [{ scale: 0.4 + 2.2 * ease(p) }] };
  });
  const pin = useAnimatedStyle(() => ({
    transform: [{ scale: t.value < FOLD ? 1 - glide(part(t.value, 130, 200)) : Math.max(0, spring(part(t.value, BURST, 440))) }],
  }));
  const house = useAnimatedStyle(() => ({ transform: [{ scale: t.value < FOLD ? 1 : Math.max(0, spring(part(t.value, BURST + 170, 380))) }] }));
  // The light in the door flickers once, as a bulb does, and stays on.
  const door = useAnimatedStyle(() => ({
    opacity: t.value < FOLD ? 1 : interpolate(part(t.value, BURST + 470, 260), [0, 0.25, 0.45, 0.6, 1], [0, 1, 0.2, 1, 1]),
  }));
  const wave = useAnimatedStyle(() => {
    const p = part(t.value, BURST + 40, 760);
    return { opacity: p > 0 ? 0.75 * (1 - p) : 0, transform: [{ scale: 1 + (reach - 1) * ease(p) }] };
  }, [reach]);
  const echo = useAnimatedStyle(() => {
    const p = part(t.value, BURST + 200, 800);
    return { opacity: p > 0 ? 0.4 * (1 - p) : 0, transform: [{ scale: 1 + (reach * 0.7 - 1) * ease(p) }] };
  }, [reach]);
  const name = useAnimatedStyle(() => ({ transform: [{ translateY: 66 * (1 - ease(part(t.value, BURST + 380, 460))) }] }));
  const area = useAnimatedStyle(() => {
    const p = part(t.value, BURST + 640, 300);
    return { opacity: p, transform: [{ translateY: 10 * (1 - ease(p)) }] };
  });
  const words = useAnimatedStyle(() => ({ opacity: interpolate(lift.value, [0, 0.35], [1, 0], "clamp"), transform: [{ translateY: -50 * lift.value }] }));

  const pieces = [{ from: START, to: BEND, shown: first }, { from: BEND, to: { x: 560, y: 408 }, shown: second }];
  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, box ? null : { backgroundColor: color.deep }, all]}
      onLayout={(e) => {
        const { width: w, height: h } = e.nativeEvent.layout;
        setBox((was) => (was && was.width === w && was.height === h ? was : { width: w, height: h }));
      }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents={off ? "none" : "auto"}
      testID="splash"
    >
      {box ? (
        <Pressable style={StyleSheet.absoluteFill} onPress={() => { rate.value = HURRY; }} accessible={false}>
          <Animated.View style={[StyleSheet.absoluteFill, ground]}>
            <DeepGround width={width} edge={groundEdge} dip={dip} road />
          </Animated.View>

          <Animated.View style={[styles.words, { top: home.y + SIZE + 14 }, words]}>
            <View style={styles.rising}>
              <Animated.View style={[styles.name, name]}><Wordmark height={44} />{tag ? <NameTag text={tag} /> : null}</Animated.View>
            </View>
            <Animated.View style={area}><Text style={styles.area}>{AREA}</Text></Animated.View>
          </Animated.View>

          <Animated.View style={[styles.mark, { left: home.x, top: home.y }, mark]}>
            <Animated.View style={[styles.mark, view]}>
              <Animated.View style={[StyleSheet.absoluteFill, town]}>
                {TOWN.map((place, i) => <View key={i} style={[place, { backgroundColor: color.brand }]} />)}
              </Animated.View>
              <Animated.View style={[disc(HEAD.x, HEAD.y, HEAD_RING), styles.wave, wave]} />
              <Animated.View style={[disc(HEAD.x, HEAD.y, HEAD_RING), styles.wave, echo]} />

              <View style={[bar(288, 200, 288, 824, 112), styles.street]} />
              <View style={[bar(288, 680, 448, 520, 112), styles.street]} />
              {pieces.map((p, i) => <Piece key={`edge${i}`} {...p} wide={152} fill={color.deep} />)}
              {pieces.map((p, i) => <Piece key={`road${i}`} {...p} wide={112} fill={color.live} />)}
              {pieces.map((p, i) => <Piece key={`line${i}`} {...p} wide={16} fill={color.brandStrong} />)}
              <Animated.View style={[disc(NODE.x, NODE.y, 20), { backgroundColor: color.brandStrong }, node]} />
              <Animated.View style={[disc(START.x, START.y, 128), styles.wave, here]} />
              <View style={[disc(START.x, START.y, 56), { backgroundColor: color.live }]} />
              <View style={[disc(START.x, START.y, 34), { backgroundColor: color.deep }]} />
              <View style={[disc(START.x, START.y, 15), styles.street]} />

              <Animated.View style={[styles.origin, light]}>
                <View style={[disc(0, 0, 104), { backgroundColor: color.live, opacity: 0.35 }]} />
                <View style={[disc(0, 0, 50), styles.street]} />
              </Animated.View>

              <Animated.View style={[styles.mark, { transformOrigin: [TIP.x * S, TIP.y * S, 0] }, pin]}>
                <View style={styles.pin} />
                <View style={[disc(HEAD.x, HEAD.y, 110), { backgroundColor: color.deep }]} />
                <Animated.View style={[styles.home, house]}>
                  <HomeShape />
                  <Animated.View style={[StyleSheet.absoluteFill, door]}><DoorLight /></Animated.View>
                </Animated.View>
              </Animated.View>
            </Animated.View>
          </Animated.View>
        </Pressable>
      ) : null}
    </Animated.View>
  );
}

const HEAD_RING = 148;

const styles = StyleSheet.create({
  mark: { position: "absolute", width: SIZE, height: SIZE, transformOrigin: "top left" },
  origin: { position: "absolute", left: 0, top: 0 },
  clip: { overflow: "hidden" },
  street: { backgroundColor: color.canvas },
  wave: { borderWidth: 12 * S, borderColor: color.live },
  // A circle with one square corner, which is where the route comes in.
  pin: {
    position: "absolute", left: 524 * S, top: 132 * S, width: 312 * S, height: 312 * S, backgroundColor: color.live,
    borderRadius: 156 * S, borderBottomLeftRadius: 8 * S,
  },
  home: { position: "absolute", left: HOME_BOX.x * S, top: HOME_BOX.y * S, width: HOME_BOX.width * S, height: HOME_BOX.height * S },
  words: { position: "absolute", left: 0, right: 0, alignItems: "center", gap: 8 },
  rising: { overflow: "hidden", paddingVertical: 4 },
  name: { flexDirection: "row", alignItems: "center", gap: 10 },
  area: { ...type.bodyStrong, color: color.canvas },
});
