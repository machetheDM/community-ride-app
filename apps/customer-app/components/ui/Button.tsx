import React from "react";
import {
  ActivityIndicator, Pressable, StyleSheet, Text, View,
  type GestureResponderEvent, type StyleProp, type ViewStyle,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { color, radius, size, space } from "@/constants/theme";

type Variant = "primary" | "secondary" | "outline" | "ghost" | "danger";

interface ButtonProps {
  title: string;
  onPress?: (e: GestureResponderEvent) => void;
  /** `primary` is ink: the one main action on a screen. Use it once per screen. */
  variant?: Variant;
  size?: "lg" | "md";
  icon?: React.ComponentProps<typeof Ionicons>["name"];
  /** A value on the right of a wide button, such as the fare: "Request Sedan · R54.00". */
  trailing?: string;
  loading?: boolean;
  disabled?: boolean;
  fullWidth?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

const TONE: Record<Variant, { bg: string; fg: string; border: string; pressed: string }> = {
  primary: { bg: color.ink, fg: color.onInk, border: color.ink, pressed: color.ink2 },
  secondary: { bg: color.surface, fg: color.ink, border: color.surface, pressed: color.sunken },
  outline: { bg: color.canvas, fg: color.ink, border: color.lineStrong, pressed: color.surface },
  ghost: { bg: "transparent", fg: color.ink, border: "transparent", pressed: color.surface },
  danger: { bg: color.canvas, fg: color.danger, border: color.danger, pressed: color.dangerSoft },
};

/**
 * Every button in the app. It is at least 44 points high, shows a spinner and refuses a
 * second press while `loading`, and says "busy" to a screen reader, so a slow network never
 * sends the same request twice.
 */
export function Button({
  title, onPress, variant = "primary", size: sz = "lg", icon, trailing,
  loading = false, disabled = false, fullWidth = true,
  accessibilityLabel, accessibilityHint, testID, style,
}: ButtonProps) {
  const tone = TONE[variant];
  const inactive = disabled || loading;
  const height = sz === "lg" ? size.button : size.buttonSm;

  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? (trailing ? `${title}, ${trailing}` : title)}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: inactive, busy: loading }}
      style={({ pressed }) => [
        styles.base,
        {
          height,
          backgroundColor: pressed ? tone.pressed : tone.bg,
          borderColor: tone.border,
          alignSelf: fullWidth ? "stretch" : "flex-start",
          paddingHorizontal: sz === "lg" ? space.xl : space.lg,
          justifyContent: trailing && !loading ? "space-between" : "center",
        },
        disabled && !loading && styles.disabled,
        pressed && styles.pressed,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={tone.fg} />
      ) : (
        <>
          <View style={styles.left}>
            {icon ? <Ionicons name={icon} size={sz === "lg" ? 20 : 18} color={tone.fg} /> : null}
            <Text style={[styles.title, sz === "md" && styles.titleMd, { color: tone.fg }]} numberOfLines={1}>
              {title}
            </Text>
          </View>
          {trailing ? (
            <Text style={[styles.title, styles.trailing, { color: tone.fg }]} numberOfLines={1}>{trailing}</Text>
          ) : null}
        </>
      )}
    </Pressable>
  );
}

interface IconButtonProps {
  icon: React.ComponentProps<typeof Ionicons>["name"];
  /** Required: an icon alone says nothing to a screen reader. */
  label: string;
  onPress?: () => void;
  variant?: "plain" | "filled" | "ink";
  disabled?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/** A round 44-point button for one icon: back, close, add, call. */
export function IconButton({ icon, label, onPress, variant = "filled", disabled, testID, style }: IconButtonProps) {
  const bg = variant === "ink" ? color.ink : variant === "filled" ? color.surface : "transparent";
  const fg = variant === "ink" ? color.onInk : color.ink;
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(disabled) }}
      hitSlop={4}
      style={({ pressed }) => [
        styles.icon,
        { backgroundColor: pressed ? (variant === "ink" ? color.ink2 : color.sunken) : bg },
        disabled && styles.disabled,
        style,
      ]}
    >
      <Ionicons name={icon} size={20} color={fg} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: "row",
    alignItems: "center",
    // Pill-ended, like the booking reference's main action (docs/ui/round-2-direction.md).
    borderRadius: radius.pill,
    borderWidth: 1.5,
    gap: space.sm,
  },
  left: { flexDirection: "row", alignItems: "center", gap: space.sm, flexShrink: 1 },
  title: { fontSize: 16, fontWeight: "700", letterSpacing: -0.1 },
  titleMd: { fontSize: 15 },
  trailing: { fontVariant: ["tabular-nums"] },
  disabled: { opacity: 0.4 },
  pressed: { transform: [{ scale: 0.985 }] },
  icon: {
    width: size.touch,
    height: size.touch,
    borderRadius: size.touch / 2,
    alignItems: "center",
    justifyContent: "center",
  },
});
