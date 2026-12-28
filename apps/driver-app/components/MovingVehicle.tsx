import React, { useCallback, useEffect, useRef, useState } from "react";
import { Animated, Easing, StyleSheet, View } from "react-native";
import { useFocusEffect } from "expo-router";
import type { PictureName } from "@/constants/pictures";
import { color, motion } from "@/constants/theme";
import { Picture } from "@/components/Picture";
import { easeOut, nativeDriver, useReduceMotion } from "@/components/ui/Motion";

/**
 * The 3D pictures in motion (the owner's idea, 28 December 2026). Each movement says something:
 * the vehicle comes in when you go online and its engine turns over while you wait; the car or the
 * parcel travels to the step you are on. They are flat pictures, so they drive, tilt and hop, and
 * the wheels do not turn. Only transform and opacity move, on the native thread; between movements
 * nothing is drawn, for the battery; under reduce motion everything is simply where it belongs.
 */

/** How long the engine turns over, and how long it then rests. */
const SHAKE = 110;
const SHAKES = 7;
const REST = 5200;

/** Your own vehicle on home. The pictures face left, so it drives in from the right. */
export function HomeVehicle({ picture, on, width, height }: { picture: PictureName; on: boolean; width: number; height: number }) {
  const reduce = useReduceMotion();
  const drive = useRef(new Animated.Value(on ? 1 : 0)).current;
  const engine = useRef(new Animated.Value(0)).current;
  const [seen, setSeen] = useState(false);
  // Not behind another screen: a job in hand covers this one for as long as it lasts.
  useFocusEffect(useCallback(() => { setSeen(true); return () => setSeen(false); }, []));

  useEffect(() => {
    if (reduce) { drive.setValue(on ? 1 : 0); return; }
    // Online: away to the right, then in. Offline: it only dims, where it stands.
    if (on) drive.setValue(0);
    const move = Animated.timing(drive, { toValue: on ? 1 : 0, duration: on ? 700 : motion.slow, easing: easeOut, useNativeDriver: nativeDriver });
    move.start();
    return () => move.stop();
  }, [drive, on, reduce]);

  useEffect(() => {
    if (reduce || !on || !seen) { engine.setValue(0); return; }
    const beat = (toValue: number) => Animated.timing(engine, { toValue, duration: SHAKE, easing: Easing.inOut(Easing.quad), useNativeDriver: nativeDriver });
    const run = Animated.loop(Animated.sequence([
      Animated.delay(900),
      ...Array.from({ length: SHAKES }, (_, i) => beat(i % 2 ? -1 : 1)),
      beat(0),
      Animated.delay(REST),
    ]));
    run.start();
    return () => run.stop();
  }, [engine, on, seen, reduce]);

  const opacity = drive.interpolate({ inputRange: [0, 1], outputRange: [0.5, 1] });
  // Leaving, it stays put and dims; the way in is what starts from outside.
  const translateX = on ? drive.interpolate({ inputRange: [0, 1], outputRange: [width * 0.9, 0] }) : 0;
  const lean = on ? drive.interpolate({ inputRange: [0, 0.75, 0.9, 1], outputRange: ["2.5deg", "2.5deg", "-1.5deg", "0deg"] }) : "0deg";
  return (
    <Animated.View style={{ opacity, transform: [{ translateX }, { rotate: lean }] }}>
      <Animated.View
        style={{
          transform: [
            { translateY: engine.interpolate({ inputRange: [-1, 1], outputRange: [1.2, -1.2] }) },
            { rotate: engine.interpolate({ inputRange: [-1, 1], outputRange: ["-0.5deg", "0.5deg"] }) },
          ],
        }}
      >
        <Picture name={picture} width={width} height={height}>{null}</Picture>
      </Animated.View>
    </Animated.View>
  );
}

const RIDER = { width: 58, height: 40 };

/** The car or the parcel over a job's three stops, travelling to the one you are on. */
export function StripRider({ picture, at, track }: { picture: PictureName; at: 0 | 1 | 2; /** From the first stop's middle to the last's. */ track: number }) {
  const reduce = useReduceMotion();
  const x = useRef(new Animated.Value(at)).current;
  const [from, setFrom] = useState<number>(at);
  useEffect(() => {
    if (reduce) { x.setValue(at); setFrom(at); return; }
    const move = Animated.timing(x, { toValue: at, duration: 900, easing: Easing.inOut(Easing.cubic), useNativeDriver: nativeDriver });
    move.start(({ finished }) => { if (finished) setFrom(at); });
    return () => move.stop();
  }, [x, at, reduce]);
  if (track <= 0) return null;
  // A parcel is lifted and set down; a car stays on the road.
  const hop = picture === "parcel" && from !== at
    ? x.interpolate({ inputRange: [Math.min(from, at), (from + at) / 2, Math.max(from, at)], outputRange: [0, -7, 0], extrapolate: "clamp" })
    : 0;
  return (
    <Animated.View
      style={[styles.rider, { transform: [{ translateX: x.interpolate({ inputRange: [0, 2], outputRange: [0, track] }) }, { translateY: hop }] }]}
      pointerEvents="none"
    >
      {/* Facing the way it travels. A parcel carries our mark, which must not be mirrored. */}
      <View style={picture === "parcel" ? null : styles.turned}>
        <Picture name={picture} width={RIDER.width} height={RIDER.height}>{null}</Picture>
      </View>
      <View style={styles.shade} />
    </Animated.View>
  );
}

/** How far a strip moves its stops down to make room. */
export const STRIP_ROOM = RIDER.height + 2;

/** The end of a job: its picture drops in and settles, once. */
export function Landing({ children }: { children: React.ReactNode }) {
  const reduce = useReduceMotion();
  const v = useRef(new Animated.Value(reduce ? 1 : 0)).current;
  useEffect(() => {
    if (reduce) { v.setValue(1); return; }
    const drop = Animated.timing(v, { toValue: 1, duration: 720, easing: Easing.bounce, useNativeDriver: nativeDriver });
    drop.start();
    return () => drop.stop();
  }, [v, reduce]);
  return (
    <Animated.View style={{ alignItems: "center", opacity: v.interpolate({ inputRange: [0, 0.2], outputRange: [0, 1], extrapolate: "clamp" }), transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [-70, 0] }) }] }}>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  rider: { position: "absolute", left: 17 - RIDER.width / 2, top: 0, width: RIDER.width },
  turned: { transform: [{ scaleX: -1 }] },
  shade: { alignSelf: "center", width: RIDER.width * 0.6, height: 3, borderRadius: 2, marginTop: -2, backgroundColor: color.ink, opacity: 0.12 },
});
