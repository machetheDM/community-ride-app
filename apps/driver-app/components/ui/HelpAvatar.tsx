import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, View } from "react-native";
import { color } from "@/constants/theme";

const native = Platform.OS !== "web";

/**
 * The help chat's face (ADR 0013): our own drawing, a round face with two eyes and a
 * small smile, built from plain views so it costs no image and scales cleanly.
 *
 * It looks alive without moving much: it breathes (a slow swell and a soft halo, one
 * breath every four seconds), blinks now and then at uneven gaps, and while the chat
 * looks for an article it "thinks": the eyes glance up and to the side and the breath
 * quickens a little.
 *
 * Reduce motion: when the phone asks for less motion, nothing loops. The face is still,
 * and "thinking" is shown by the eyes' position alone.
 */

/** Follows the system setting, including a change while the screen is open. */
export function useReduceMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    let live = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((on) => {
        if (live) setReduce(on);
      })
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduce);
    return () => {
      live = false;
      sub.remove();
    };
  }, []);
  return reduce;
}

export function HelpAvatar({ size = 56, thinking = false }: { size?: number; thinking?: boolean }) {
  const reduce = useReduceMotion();
  const breath = useRef(new Animated.Value(0)).current;
  const blink = useRef(new Animated.Value(1)).current;
  const look = useRef(new Animated.Value(0)).current;

  // Breathing: in and out, eased, forever. Quicker while thinking.
  useEffect(() => {
    if (reduce) {
      breath.setValue(0);
      return;
    }
    const half = thinking ? 1100 : 2000;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breath, { toValue: 1, duration: half, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
        Animated.timing(breath, { toValue: 0, duration: half, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [breath, reduce, thinking]);

  // Blinking: a quick close and open, at uneven gaps of two to six seconds.
  useEffect(() => {
    if (reduce) {
      blink.setValue(1);
      return;
    }
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;
    const next = () => {
      timer = setTimeout(() => {
        Animated.sequence([
          Animated.timing(blink, { toValue: 0.1, duration: 70, useNativeDriver: native }),
          Animated.timing(blink, { toValue: 1, duration: 110, useNativeDriver: native }),
        ]).start(() => {
          if (!stopped) next();
        });
      }, 2000 + Math.random() * 4000);
    };
    next();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [blink, reduce]);

  // Thinking: the eyes glance up and aside. Moved at once when motion is reduced.
  useEffect(() => {
    if (reduce) {
      look.setValue(thinking ? 1 : 0);
      return;
    }
    Animated.timing(look, { toValue: thinking ? 1 : 0, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: native }).start();
  }, [look, reduce, thinking]);

  const scale = breath.interpolate({ inputRange: [0, 1], outputRange: [1, 1.045] });
  const haloScale = breath.interpolate({ inputRange: [0, 1], outputRange: [1.06, 1.22] });
  const haloOpacity = breath.interpolate({ inputRange: [0, 1], outputRange: [0.18, 0.34] });
  const eyeX = look.interpolate({ inputRange: [0, 1], outputRange: [0, size * 0.06] });
  const eyeY = look.interpolate({ inputRange: [0, 1], outputRange: [0, -size * 0.07] });

  const eyeW = size * 0.11;
  const eyeH = size * 0.17;
  const eye = { width: eyeW, height: eyeH, borderRadius: eyeW / 2, backgroundColor: color.ink };

  return (
    <View
      style={{ width: size * 1.3, height: size * 1.3, alignItems: "center", justifyContent: "center" }}
      accessible
      accessibilityRole="image"
      accessibilityLabel={thinking ? "The help assistant, looking for an answer" : "The help assistant"}
    >
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          {
            margin: size * 0.15,
            borderRadius: size,
            backgroundColor: color.brand,
            opacity: reduce ? 0.2 : haloOpacity,
            transform: [{ scale: reduce ? 1.1 : haloScale }],
          },
        ]}
      />
      <Animated.View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: color.brandSoft,
          borderWidth: Math.max(2, size * 0.04),
          borderColor: color.brand,
          alignItems: "center",
          justifyContent: "center",
          transform: [{ scale }],
        }}
      >
        <Animated.View
          style={{
            flexDirection: "row",
            gap: size * 0.2,
            marginTop: -size * 0.04,
            transform: [{ translateX: eyeX }, { translateY: eyeY }],
          }}
        >
          <Animated.View style={[eye, { transform: [{ scaleY: blink }] }]} />
          <Animated.View style={[eye, { transform: [{ scaleY: blink }] }]} />
        </Animated.View>
        <View
          style={{
            marginTop: size * 0.08,
            width: size * 0.3,
            height: size * 0.13,
            borderBottomLeftRadius: size * 0.15,
            borderBottomRightRadius: size * 0.15,
            borderWidth: Math.max(2, size * 0.04),
            borderTopWidth: 0,
            borderColor: color.ink,
            opacity: thinking ? 0 : 1,
          }}
        />
        {thinking && (
          <View
            style={{
              position: "absolute",
              bottom: size * 0.2,
              width: size * 0.16,
              height: size * 0.04 + 2,
              borderRadius: size,
              backgroundColor: color.ink,
            }}
          />
        )}
      </Animated.View>
    </View>
  );
}
