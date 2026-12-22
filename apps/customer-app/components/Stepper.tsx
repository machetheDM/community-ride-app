import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { MAX_QTY } from "@/context/BasketContext";
import { RollNumber } from "@/components/ui";
import { color, radius, shadow, size, space } from "@/constants/theme";

/**
 * How many of one thing. On a card it is a lone + until there is one in the basket; on the product
 * page it is always whole and starts at one. The number changes as it is pressed; it only rolls after.
 */
export function Stepper({ name, qty, onAdd, onRemove, min = 0, disabled, wide }: {
  name: string;
  qty: number;
  onAdd: () => void;
  onRemove: () => void;
  min?: number;
  disabled?: boolean;
  wide?: boolean;
}) {
  const open = wide || qty > 0;
  return (
    <View style={[styles.box, wide ? styles.wide : styles.lifted]}>
      {open ? (
        <>
          <Round icon="remove" label={`Remove one ${name}`} onPress={onRemove} disabled={qty <= min} light={wide} />
          <View style={{ minWidth: wide ? 28 : 20, alignItems: "center" }} accessible accessibilityLiveRegion="polite" accessibilityLabel={`${qty} ${name}`}>
            <RollNumber value={qty} style={[styles.qty, wide && styles.qtyWide]} />
          </View>
        </>
      ) : null}
      <Round icon="add" label={`Add ${name}`} onPress={onAdd} disabled={disabled || qty >= MAX_QTY} light={wide} />
    </View>
  );
}

function Round({ icon, label, onPress, disabled, light }: { icon: "add" | "remove"; label: string; onPress: () => void; disabled?: boolean; light?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(disabled) }}
      style={({ pressed }) => [
        styles.round,
        light ? styles.roundLight : icon === "remove" ? styles.roundGrey : null,
        pressed && styles.pressed,
        disabled && { opacity: 0.4 },
      ]}
    >
      <Ionicons name={icon} size={22} color={icon === "remove" ? color.ink : color.brandStrong} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: "row", alignItems: "center", borderRadius: radius.pill },
  lifted: { backgroundColor: color.canvas, ...shadow.float },
  wide: { backgroundColor: color.surface, height: 58, paddingHorizontal: 7, gap: 6 },
  round: { width: size.touch, height: size.touch, borderRadius: radius.pill, alignItems: "center", justifyContent: "center", backgroundColor: color.brandSoft },
  roundGrey: { backgroundColor: color.surface },
  roundLight: { backgroundColor: color.canvas },
  pressed: { transform: [{ scale: 0.92 }] },
  qty: { fontSize: 16, fontWeight: "800", color: color.ink, fontVariant: ["tabular-nums"], paddingHorizontal: space.xxs },
  qtyWide: { fontSize: 19 },
});
