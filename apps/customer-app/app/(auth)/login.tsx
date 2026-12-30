import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator, Animated, Keyboard, Platform, Pressable, StyleSheet, Text, TextInput, View, useWindowDimensions,
} from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { DeepGround } from "@/components/brand/DeepGround";
import { PageGround } from "@/components/brand/PageGround";
import { KMark } from "@/components/brand/KMark";
import { Wordmark } from "@/components/brand/Wordmark";
import { welcomeLanding } from "@/components/brand/placement";
import { Picture } from "@/components/Picture";
import { Alert, Rise, SlideIn, VehicleArt } from "@/components/ui";
import { easeOut, nativeDriver, useReduceMotion } from "@/components/ui/Motion";
import { API_URL } from "@/constants/api";
import { AREA } from "@/constants/brand";
import { headline } from "@/constants/fonts";
import { color, motion, radius, space, type } from "@/constants/theme";
import { useServices } from "@/context/ServicesContext";
import { useSplashGone } from "@/context/SplashContext";
import { useLightStatusBar } from "@/hooks/useStatusBar";
import { toSaMobile } from "@/lib/phone";

/**
 * Welcome and sign-in (the owner's choice, 22 December 2026). The splash's green ground stays as
 * the top of this screen, with the route running off its curve; the number and its button sit
 * under it. Typing slides the page up so the button stays above the keyboard.
 */
export default function LoginScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const [height, setHeight] = useState(window.height);
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const [focused, setFocused] = useState(false);
  const shown = useSplashGone();
  const { rides } = useServices();
  useLightStatusBar();

  // Measured before the keyboard is ever up: a phone that shrinks the window for it must not
  // move the ground as well.
  const landing = welcomeLanding(height, insets.top, insets.bottom);
  const formTop = landing.edge + 122;
  const roomy = landing.edge >= 390;
  const { lift, formBottom } = useKeyboardLift();

  const handleSubmit = async () => {
    // The screen shows +27; most people type the nine digits after it (lib/phone.ts).
    const mobile = toSaMobile(phone);
    if (!mobile) {
      Alert.alert("Check the number", "Type the 9 digits after +27.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/auth/request-otp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: mobile }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed to send OTP");

      // The API wraps its reply as { success, data }; the code (development only) is in data.data.
      router.push({ pathname: "/(auth)/verify", params: { phone: mobile, devCode: data.data?.code } });
    } catch (err: unknown) {
      Alert.alert("Error", err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  };

  const shift = landing.edge - 440;
  return (
    <View
      style={styles.page}
      onLayout={(e) => {
        const h = e.nativeEvent.layout.height;
        if (!Keyboard.isVisible?.() && h > 0) setHeight(h);
      }}
    >
      <PageGround scene="homes" />
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateY: lift }] }]}>
        <DeepGround width={window.width} edge={landing.edge} dip={landing.dip} road />

        <View style={[styles.lockup, { left: landing.mark.x, top: landing.mark.y }]}>
          <KMark size={landing.mark.size} />
          <Wordmark height={21} />
        </View>

        {shown ? (
          <>
            {roomy ? (
              <Rise index={5} style={[styles.artwork, { top: shift, left: (window.width - 390) / 2 }]}>
                <Svg width={390} height={580}>
                  <Path d="M322 232H350L376 258V372L352 396M60 262L14 308V392L42 420" fill="none" stroke={color.live} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
                  <Circle cx={376} cy={314} r={6} fill={color.deep} stroke={color.live} strokeWidth={4} />
                  <Circle cx={14} cy={350} r={6} fill={color.deep} stroke={color.live} strokeWidth={4} />
                  <Circle cx={352} cy={396} r={7} fill={color.canvas} stroke={color.live} strokeWidth={4} />
                  <Circle cx={60} cy={262} r={7} fill={color.canvas} stroke={color.live} strokeWidth={4} />
                </Svg>
              </Rise>
            ) : null}

            <SlideIn value="rider" style={[styles.rider, { top: roomy ? 214 + shift : insets.top + 112, height: landing.edge + 54 - (roomy ? 214 + shift : insets.top + 112) }]}>
              <Picture name="welcomeRider" width="100%" height={landing.edge + 54 - (roomy ? 214 + shift : insets.top + 112)}>
                <VehicleArt type="SCOOTER" size={Math.min(270, landing.edge * 0.6)} style={styles.scooter} />
              </Picture>
            </SlideIn>

            <Rise index={3} style={[styles.headBox, { top: insets.top + 50 }]}>
              <Text style={[styles.head, roomy ? null : styles.headSmall]} accessibilityRole="header" maxFontSizeMultiplier={1.15}>
                {"Kasi,\nlet’s move."}
              </Text>
            </Rise>

            {roomy ? (
              <>
                <Rise index={6} style={[styles.pill, { right: space.lg, top: 214 + shift }]}>
                  <Ionicons name="storefront-outline" size={16} color={color.ink} />
                  <Text style={styles.pillText} maxFontSizeMultiplier={1.2}>From the shops</Text>
                </Rise>
                <Rise index={7} style={[styles.pill, { left: 14, top: 494 + shift }]}>
                  <Ionicons name="location-outline" size={16} color={color.ink} />
                  <Text style={styles.pillText} maxFontSizeMultiplier={1.2}>To your gate</Text>
                </Rise>
              </>
            ) : null}

            <Rise index={2} style={[styles.formBox, { top: formTop }]}>
              <View style={styles.form} onLayout={(e) => { formBottom.current = formTop + e.nativeEvent.layout.height; }}>
                <Text style={styles.title} maxFontSizeMultiplier={1.2}>{rides ? "Rides, food and shopping" : "Food and shopping"}</Text>
                <Text style={styles.area}>{AREA}</Text>
                <View style={[styles.field, focused && styles.fieldOn]}>
                  <Text style={styles.prefix}>+27</Text>
                  <View style={styles.divider} />
                  <TextInput
                    style={styles.input}
                    placeholder="Nine digits after +27"
                    placeholderTextColor={color.muted}
                    keyboardType="phone-pad"
                    value={phone}
                    onChangeText={setPhone}
                    onFocus={() => setFocused(true)}
                    onBlur={() => setFocused(false)}
                    onSubmitEditing={handleSubmit}
                    maxLength={15}
                    accessibilityLabel="Mobile number, the nine digits after plus 27"
                    testID="phone-input"
                  />
                </View>
                <Pressable
                  style={({ pressed }) => [styles.button, pressed && styles.pressed, loading && { opacity: 0.6 }]}
                  onPress={handleSubmit}
                  disabled={loading}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: loading, busy: loading }}
                  testID="send-code"
                >
                  {loading ? <ActivityIndicator color={color.onInk} /> : (
                    <>
                      <Text style={styles.buttonText}>Send me a code</Text>
                      <View style={styles.go}><Ionicons name="arrow-forward" size={20} color={color.ink} /></View>
                    </>
                  )}
                </Pressable>
                <Text style={styles.small}>One six-digit code by SMS. No password.</Text>
              </View>
            </Rise>
          </>
        ) : null}
      </Animated.View>
    </View>
  );
}

/** Slides the page up by just enough to keep the form above the keyboard, whether or not the phone shrinks the window. */
function useKeyboardLift() {
  const reduce = useReduceMotion();
  const lift = useRef(new Animated.Value(0)).current;
  const formBottom = useRef(0);
  useEffect(() => {
    const to = (value: number) => {
      if (reduce) { lift.setValue(value); return; }
      Animated.timing(lift, { toValue: value, duration: motion.base, easing: easeOut, useNativeDriver: nativeDriver }).start();
    };
    const ios = Platform.OS === "ios";
    const up = Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", (e) => {
      to(Math.min(0, e.endCoordinates.screenY - formBottom.current - space.sm));
    });
    const down = Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", () => to(0));
    return () => { up.remove(); down.remove(); };
  }, [lift, reduce]);
  return { lift, formBottom };
}

const styles = StyleSheet.create({
  page: { flex: 1, overflow: "hidden" },
  lockup: { position: "absolute", flexDirection: "row", alignItems: "center", gap: 7 },
  artwork: { position: "absolute", width: 390, height: 580, pointerEvents: "none" },
  headBox: { position: "absolute", left: space.xl + 4 },
  head: { ...headline, fontSize: 52, lineHeight: 52, letterSpacing: -2.2, color: color.canvas },
  headSmall: { fontSize: 38, lineHeight: 39, letterSpacing: -1.5 },
  rider: { position: "absolute", left: 0, right: 0, alignItems: "center", justifyContent: "center" },
  scooter: { transform: [{ rotate: "62deg" }] },
  pill: {
    position: "absolute", flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: color.canvas,
    borderRadius: radius.pill, paddingVertical: 7, paddingLeft: 10, paddingRight: 13,
  },
  pillText: { fontSize: 13.5, fontWeight: "700", color: color.ink },
  formBox: { position: "absolute", left: space.xl + 4, right: space.xl + 4 },
  form: { alignItems: "stretch" },
  title: { ...headline, fontSize: 24, lineHeight: 29, letterSpacing: -0.7, color: color.ink, textAlign: "center" },
  area: { ...type.body, color: color.muted, textAlign: "center", marginBottom: space.md },
  field: {
    flexDirection: "row", alignItems: "center", height: 58, borderRadius: radius.pill, backgroundColor: color.canvas,
    paddingHorizontal: 22, marginBottom: space.md, borderWidth: 2, borderColor: color.lineStrong,
  },
  fieldOn: { borderColor: color.ink },
  prefix: { fontSize: 17, fontWeight: "700", color: color.ink },
  divider: { width: 1, height: 24, backgroundColor: color.lineStrong, marginHorizontal: 14 },
  input: { flex: 1, minWidth: 0, height: "100%", fontSize: 17, fontWeight: "500", color: color.ink, outlineWidth: 0 },
  button: {
    height: 58, borderRadius: radius.pill, backgroundColor: color.ink, flexDirection: "row",
    alignItems: "center", justifyContent: "center", gap: 10,
  },
  pressed: { transform: [{ scale: 0.98 }] },
  buttonText: { fontSize: 17, fontWeight: "700", color: color.onInk },
  go: { width: 36, height: 36, borderRadius: radius.pill, backgroundColor: color.live, alignItems: "center", justifyContent: "center" },
  small: { ...type.caption, fontSize: 13, lineHeight: 18, textAlign: "center", marginTop: 10 },
});
