import React, { useState } from "react";
import {
  KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  type StyleProp, type TextInputProps, type ViewStyle,
  useWindowDimensions,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { color, radius, size, space, type } from "@/constants/theme";
import { IconButton } from "./Button";
import { RollNumber, SlideUp } from "./Motion";

interface FieldProps {
  label: string;
  hint?: string;
  /** Shown under the field in red, and read out: the field's own problem. */
  error?: string | null;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}

/** A label above, a hint or an error below, anything in between. */
export function Field({ label, hint, error, children, style }: FieldProps) {
  return (
    <View style={[styles.field, style]}>
      <Text style={styles.label}>{label}</Text>
      {children}
      {error ? (
        <Text style={styles.error} accessibilityRole="alert" accessibilityLiveRegion="polite">{error}</Text>
      ) : hint ? (
        <Text style={type.caption}>{hint}</Text>
      ) : null}
    </View>
  );
}

interface TextFieldProps extends TextInputProps {
  label: string;
  hint?: string;
  error?: string | null;
  icon?: React.ComponentProps<typeof Ionicons>["name"];
  containerStyle?: StyleProp<ViewStyle>;
}

/** A text box 52 points high whose border turns ink while it has focus. */
export function TextField({ label, hint, error, icon, containerStyle, onFocus, onBlur, style, ...input }: TextFieldProps) {
  const [focused, setFocused] = useState(false);
  return (
    <Field label={label} hint={hint} error={error} style={containerStyle}>
      <View style={[styles.box, focused && styles.boxFocused, error ? styles.boxError : null]}>
        {icon ? <Ionicons name={icon} size={18} color={color.muted} /> : null}
        <TextInput
          placeholderTextColor={color.subtle}
          accessibilityLabel={label}
          accessibilityHint={hint}
          {...input}
          onFocus={(e) => { setFocused(true); onFocus?.(e); }}
          onBlur={(e) => { setFocused(false); onBlur?.(e); }}
          style={[styles.input, style]}
        />
      </View>
    </Field>
  );
}

interface OptionRowProps {
  title: string;
  subtitle?: string;
  icon?: React.ComponentProps<typeof Ionicons>["name"];
  /** On the right: a price, a count. */
  value?: string;
  /** The number in `value`, when a change in it should roll (a price for more people). */
  rolls?: number;
  selected: boolean;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
  /** A picture in place of the icon: a vehicle drawing. */
  leading?: React.ReactNode;
  /**
   * Rows of one card (inside a ListGroup), as in the booking reference: no border of their own,
   * a line between them, the chosen one filled grey with an ink tick.
   */
  grouped?: boolean;
  last?: boolean;
}

/** One choice among several, as a whole row: the chosen one has an ink border and a tick. */
export function OptionRow({ title, subtitle, icon, value, rolls, selected, onPress, disabled, testID, leading, grouped, last }: OptionRowProps) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected, disabled: Boolean(disabled) }}
      accessibilityLabel={[title, subtitle, value].filter(Boolean).join(", ")}
      style={({ pressed }) => [
        styles.option,
        selected && styles.optionSelected,
        grouped && styles.optionGrouped,
        grouped && !last && styles.optionDivider,
        grouped && selected && styles.optionGroupedSelected,
        pressed && !selected && { backgroundColor: color.surface },
        disabled && { opacity: 0.45 },
      ]}
    >
      {leading ? <View style={styles.optionLeading}>{leading}</View> : icon ? (
        <View style={[styles.optionIcon, selected && { backgroundColor: color.canvas }]}>
          <Ionicons name={icon} size={24} color={color.ink} />
        </View>
      ) : null}
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={type.bodyStrong}>{title}</Text>
        {subtitle ? <Text style={type.caption}>{subtitle}</Text> : null}
      </View>
      {value === undefined ? null : rolls === undefined
        ? <Text style={type.amount}>{value}</Text>
        : <RollNumber value={rolls} style={type.amount}>{value}</RollNumber>}
      <Ionicons
        name={selected ? "checkmark-circle" : "ellipse-outline"}
        size={22}
        color={selected ? color.ink : color.lineStrong}
      />
    </Pressable>
  );
}

interface SheetProps {
  visible: boolean;
  title: string;
  onClose: () => void;
  /** While true, the sheet cannot be dismissed (an order is being placed). */
  locked?: boolean;
  children: React.ReactNode;
  footer?: React.ReactNode;
}

/**
 * A panel that springs up from the bottom over a dimming screen (round 3); under reduce motion
 * the dim fades and the panel is simply there.
 */
export function Sheet({ visible, title, onClose, locked, children, footer }: SheetProps) {
  const insets = useSafeAreaInsets();
  // Of the window, not a percentage: inside the sliding view that was a share of the sheet's own
  // height, and a long sheet floated above the bottom of the screen.
  const { height } = useWindowDimensions();
  const close = () => { if (!locked) onClose(); };
  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={close}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityLabel="Close" accessibilityRole="button" />
        <SlideUp distance={480} style={{ flexShrink: 1 }}>
        <View style={[styles.sheet, { flexShrink: 1, maxHeight: Math.round(height * 0.88), paddingBottom: Math.max(insets.bottom, space.lg) }]} accessibilityViewIsModal>
          <View style={styles.handle} />
          <View style={styles.sheetHeader}>
            <Text style={type.title} accessibilityRole="header">{title}</Text>
            <IconButton icon="close" label="Close" onPress={close} disabled={locked} />
          </View>
          <ScrollView
            style={styles.sheetBody}
            contentContainerStyle={{ paddingBottom: space.lg }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {children}
          </ScrollView>
          {footer ? <View style={styles.sheetFooter}>{footer}</View> : null}
        </View>
        </SlideUp>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  field: { gap: space.sm },
  label: { ...type.label, color: color.ink2 },
  error: { ...type.caption, color: color.danger, fontWeight: "600" },
  box: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.sm,
    minHeight: size.field,
    paddingHorizontal: space.lg,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: color.line,
    backgroundColor: color.canvas,
  },
  boxFocused: { borderColor: color.ink },
  boxError: { borderColor: color.danger },
  input: { flex: 1, fontSize: 16, color: color.ink, paddingVertical: space.md },
  option: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    minHeight: 68,
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: color.line,
    backgroundColor: color.canvas,
  },
  optionSelected: { borderColor: color.ink, backgroundColor: color.canvas },
  optionGrouped: { borderWidth: 0, borderRadius: 0, backgroundColor: "transparent" },
  optionDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.line },
  optionGroupedSelected: { backgroundColor: color.sunken },
  optionLeading: { minWidth: 48, alignItems: "center", justifyContent: "center" },
  optionIcon: {
    width: 48,
    height: 48,
    borderRadius: radius.md,
    backgroundColor: color.surface,
    alignItems: "center",
    justifyContent: "center",
  },
  overlay: { flex: 1, justifyContent: "flex-end", backgroundColor: color.scrim },
  sheet: {
    backgroundColor: color.canvas,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingTop: space.sm,
    },
  handle: { width: 40, height: 5, borderRadius: 3, backgroundColor: color.lineStrong, alignSelf: "center", marginBottom: space.sm },
  sheetHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: space.xl,
    paddingBottom: space.sm,
  },
  sheetBody: { paddingHorizontal: space.xl },
  sheetFooter: { paddingHorizontal: space.xl, paddingTop: space.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
});
