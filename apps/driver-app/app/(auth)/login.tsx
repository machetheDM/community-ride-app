import React, { useState, useRef } from "react";
import { View, Text, TextInput, TouchableOpacity, StyleSheet, KeyboardAvoidingView, Platform, ActivityIndicator } from "react-native";
import { Alert, MapCanvas, SlideIn, VehicleArt } from "@/components/ui";
import { SafeAreaView } from "react-native-safe-area-context";
import type { TextInputInstance } from "react-native";
import { useRouter } from "expo-router";
import { color, radius, space, type, shadow } from "@/constants/theme";
import { AREA, DRIVER_APP_NAME } from "@/constants/brand";
import { API_URL } from "@/constants/api";
import { toSaMobile } from "@/lib/phone";

export default function LoginScreen() {
  const router = useRouter();
  const [phone, setPhone] = useState("");
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<TextInputInstance>(null);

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

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView style={styles.inner} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <View>
          {/* The intro leads with a picture (round 3): our own drawn vehicle over a drawn town. */}
          <View style={styles.art}>
            <MapCanvas />
            <SlideIn value="intro">
              <View style={styles.pair}>
                <VehicleArt type="SCOOTER" size={150} style={styles.carLeft} />
                <VehicleArt type="SEDAN" size={190} style={styles.car} />
              </View>
            </SlideIn>
          </View>
          <Text style={styles.overline}>{`${DRIVER_APP_NAME} · ${AREA}`}</Text>
          <Text style={styles.title}>Drive, deliver, get paid</Text>
          <Text style={styles.subtitle}>Sign in with the number you registered with.</Text>

          <Text style={styles.label}>Mobile number</Text>
          <View style={styles.field}>
            <Text style={styles.prefix}>+27</Text>
            <View style={styles.divider} />
            <TextInput
              ref={inputRef}
              style={styles.input}
              placeholder="Nine digits after +27"
              placeholderTextColor={color.subtle}
              keyboardType="phone-pad"
              value={phone}
              onChangeText={setPhone}
              maxLength={15}
              autoFocus
              accessibilityLabel="Mobile number, the nine digits after plus 27"
            />
          </View>
          <Text style={styles.hint}>We send a six-digit code to this number.</Text>
        </View>

        <View>
          <TouchableOpacity
            style={[styles.btn, loading && styles.btnDisabled]}
            onPress={handleSubmit}
            disabled={loading}
            activeOpacity={0.85}
          >
            {loading ? <ActivityIndicator color={color.onInk} /> : <Text style={styles.btnText}>Continue</Text>}
          </TouchableOpacity>
          <Text style={styles.footer}>Operators are approved before they can accept rides.</Text>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: color.surface },
  inner: { flex: 1, paddingHorizontal: space.xl, paddingTop: space.xxl, paddingBottom: space.xl, justifyContent: "space-between" },
  overline: { ...type.overline, color: color.brand },
  art: {
    height: 230, marginHorizontal: -space.xl, marginTop: -space.xxl, marginBottom: space.xl,
    alignItems: "center", justifyContent: "center", overflow: "hidden",
    borderBottomLeftRadius: radius.xl, borderBottomRightRadius: radius.xl,
  },
  car: { transform: [{ rotate: "-14deg" }] },
  carLeft: { transform: [{ rotate: "-14deg" }], marginRight: space.lg, marginTop: space.xxl },
  pair: { flexDirection: "row", alignItems: "center" },
  title: { ...type.hero, marginTop: space.sm },
  subtitle: { ...type.body, color: color.muted, marginTop: space.sm },
  label: { ...type.label, marginTop: space.xxl, marginBottom: space.sm },
  field: {
    flexDirection: "row", alignItems: "center", height: 56,
    backgroundColor: color.canvas, borderRadius: radius.pill, paddingHorizontal: space.xl, ...shadow.card,
  },
  prefix: { fontSize: 17, fontWeight: "700", color: color.ink },
  divider: { width: 1, height: 24, backgroundColor: color.line, marginHorizontal: space.md },
  input: { flex: 1, minWidth: 0, height: "100%", fontSize: 17, fontWeight: "500", color: color.ink, outlineWidth: 0 },
  hint: { ...type.caption, marginTop: space.sm },
  btn: {
    backgroundColor: color.ink, borderRadius: radius.pill, height: 56,
    alignItems: "center", justifyContent: "center",
  },
  btnDisabled: { opacity: 0.6 },
  btnText: { fontSize: 17, fontWeight: "700", color: color.onInk },
  footer: { ...type.caption, textAlign: "center", marginTop: space.md },
});
