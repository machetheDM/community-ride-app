import React, { useState, useRef, useEffect } from "react";
import { View, Text, TextInput, TouchableOpacity, StyleSheet, KeyboardAvoidingView, Platform, ActivityIndicator } from "react-native";
import { PageGround } from "@/components/brand/PageGround";
import { Alert } from "@/components/ui";
import { SafeAreaView } from "react-native-safe-area-context";
import type { TextInputInstance } from "react-native";
import { useRouter, useLocalSearchParams } from "expo-router";
import { Ionicons } from "@expo/vector-icons";
import { useAuth } from "@/context/AuthContext";
import { API_URL } from "@/constants/api";

import { maskPhone } from "@/lib/phone";
import { color, radius } from "@/constants/theme";
const OTP_LENGTH = 6;

export default function VerifyScreen() {
  const router = useRouter();
  const { phone, devCode } = useLocalSearchParams<{ phone: string; devCode?: string }>();
  const { signIn } = useAuth();

  const [otp, setOtp] = useState<string[]>(Array(OTP_LENGTH).fill(""));
  const [loading, setLoading] = useState(false);
  const [resendTimer, setResendTimer] = useState(60);
  const inputs = useRef<(TextInputInstance | null)[]>([]);

  useEffect(() => {
    if (devCode) {
      const chars = devCode.split("").slice(0, OTP_LENGTH);
      setOtp([...chars, ...Array(OTP_LENGTH - chars.length).fill("")]);
    }
  }, [devCode]);

  useEffect(() => {
    if (resendTimer <= 0) return;
    const t = setTimeout(() => setResendTimer((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendTimer]);

  const handleChange = (text: string, idx: number) => {
    const char = text.replace(/\D/g, "").slice(-1);
    const next = [...otp];
    next[idx] = char;
    setOtp(next);
    if (char && idx < OTP_LENGTH - 1) inputs.current[idx + 1]?.focus();
  };

  const handleKeyPress = (key: string, idx: number) => {
    if (key === "Backspace" && !otp[idx] && idx > 0) inputs.current[idx - 1]?.focus();
  };

  const handleVerify = async () => {
    const code = otp.join("");
    if (code.length < OTP_LENGTH) {
      Alert.alert("Incomplete", "Please enter all 6 digits.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/auth/verify-otp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, code }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Verification failed");

      // A server from before ADR 0010 sends no refresh token; refuse to half sign in.
      if (!data.data?.token || !data.data?.refreshToken || !data.data?.user) {
        throw new Error("Sign-in failed. Please try again.");
      }
      await signIn({ token: data.data.token, refreshToken: data.data.refreshToken, user: data.data.user });
      router.replace("/(tabs)");
    } catch (err: unknown) {
      Alert.alert("Invalid Code", err instanceof Error ? err.message : "Try again");
      setOtp(Array(OTP_LENGTH).fill(""));
      inputs.current[0]?.focus();
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    setResendTimer(60);
    await fetch(`${API_URL}/api/auth/request-otp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone }),
    });
  };

  // The last four digits only, like every screen (R11 interim).
  const maskedPhone = maskPhone(phone);

  return (
    <SafeAreaView style={styles.container}>
      <PageGround scene="homes" />
      <KeyboardAvoidingView
        style={styles.inner}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <TouchableOpacity style={styles.back} onPress={() => router.back()}>
          <Ionicons name="arrow-back" size={22} color={color.muted} />
        </TouchableOpacity>

        <View style={styles.top}>
          <View style={styles.icon}>
            <Ionicons name="chatbubble-ellipses" size={28} color={color.brand} />
          </View>
          <Text style={styles.title}>Verify your number</Text>
          <Text style={styles.subtitle}>
            We sent a 6-digit code to{"\n"}
            <Text style={styles.phone}>{maskedPhone}</Text>
          </Text>
          {devCode ? (
            <View style={styles.devBadge}>
              <Ionicons name="code-slash" size={12} color={color.brand} />
              <Text style={styles.devText}>Dev mode — code pre-filled: {devCode}</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.otpRow}>
          {otp.map((digit, idx) => (
            <TextInput
              key={idx}
              ref={(r) => { inputs.current[idx] = r; }}
              style={[styles.otpCell, digit ? styles.otpCellFilled : null]}
              value={digit}
              onChangeText={(t) => handleChange(t, idx)}
              onKeyPress={({ nativeEvent }) => handleKeyPress(nativeEvent.key, idx)}
              keyboardType="number-pad"
              maxLength={1}
              selectTextOnFocus
              autoFocus={idx === 0}
            />
          ))}
        </View>

        <TouchableOpacity
          style={[styles.btn, loading && styles.btnDisabled]}
          onPress={handleVerify}
          disabled={loading}
          activeOpacity={0.85}
        >
          {loading ? (
            <ActivityIndicator color={color.onInk} />
          ) : (
            <Text style={styles.btnText}>Confirm</Text>
          )}
        </TouchableOpacity>

        <View style={styles.resendRow}>
          <Text style={styles.resendLabel}>Didn't receive a code?</Text>
          {resendTimer > 0 ? (
            <Text style={styles.timer}>Resend in {resendTimer}s</Text>
          ) : (
            <TouchableOpacity onPress={handleResend}>
              <Text style={styles.resendBtn}>Resend</Text>
            </TouchableOpacity>
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: color.surface },
  inner: { flex: 1, paddingHorizontal: 24, paddingTop: 16, gap: 28 },
  back: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  top: { alignItems: "center", gap: 10 },
  icon: {
    width: 60, height: 60, borderRadius: 18,
    backgroundColor: color.brandSoft, borderWidth: 1, borderColor: color.brandSoft,
    alignItems: "center", justifyContent: "center",
  },
  title: { fontSize: 22, fontWeight: "800", color: color.ink },
  subtitle: { fontSize: 14, color: color.muted, textAlign: "center", lineHeight: 20 },
  phone: { color: color.ink, fontWeight: "600" },
  devBadge: {
    flexDirection: "row", alignItems: "center", gap: 6,
    backgroundColor: color.brandSoft, borderWidth: 1, borderColor: color.brandSoft,
    paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, marginTop: 4,
  },
  devText: { fontSize: 11, color: color.brand },
  otpRow: { flexDirection: "row", justifyContent: "center", gap: 10 },
  otpCell: {
    width: 48, height: 56, borderRadius: 12, borderWidth: 1.5,
    borderColor: color.line, backgroundColor: color.canvas,
    color: color.ink, fontSize: 22, fontWeight: "700", textAlign: "center",
  },
  otpCellFilled: { borderColor: color.ink },
  btn: {
    backgroundColor: color.ink, borderRadius: radius.pill, paddingVertical: 16,
    alignItems: "center", justifyContent: "center",
  },
  btnDisabled: { opacity: 0.6 },
  btnText: { fontSize: 16, fontWeight: "700", color: color.onInk },
  resendRow: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 6 },
  resendLabel: { fontSize: 13, color: color.muted },
  timer: { fontSize: 13, color: color.muted },
  resendBtn: { fontSize: 13, color: color.brand, fontWeight: "700" },
});
