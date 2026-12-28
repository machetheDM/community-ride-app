import React from "react";
import { Image, StyleSheet, View, type DimensionValue, type StyleProp, type ViewStyle } from "react-native";
import { pictureFor, type PictureName } from "@/constants/pictures";
import { color, radius } from "@/constants/theme";

/**
 * One of the approved pictures (constants/pictures.ts), standing on the bottom of its box, or
 * `children` until there is one. Decoration beside words that say the same, so a screen reader
 * skips it.
 */
export function Picture({ name, width, height, style, children }: {
  name: PictureName;
  width: DimensionValue;
  height: number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const source = pictureFor(name);
  return (
    <View
      style={[{ width, height, alignItems: "center", justifyContent: source ? "flex-end" : "center" }, style]}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {source ? <Image source={source} style={{ width: "100%", height: "100%" }} resizeMode="contain" fadeDuration={0} /> : children}
    </View>
  );
}

/** A picture at the start of a list row, on a soft green ground so a white object does not fade. */
export function RowPicture({ name }: { name: PictureName }) {
  return (
    <View style={styles.row}>
      <Picture name={name} width={62} height={48}>{null}</Picture>
    </View>
  );
}

/** A picture over an empty screen's words (EmptyState's `art`). */
export function EmptyPicture({ name }: { name: PictureName }) {
  return <Picture name={name} width={168} height={126}>{null}</Picture>;
}

const styles = StyleSheet.create({
  row: { width: 66, height: 54, borderRadius: radius.md, backgroundColor: color.brandSoft, alignItems: "center", justifyContent: "center" },
});
