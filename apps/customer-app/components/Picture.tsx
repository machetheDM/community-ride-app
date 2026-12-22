import React from "react";
import { Image, View, type DimensionValue, type StyleProp, type ViewStyle } from "react-native";
import { pictureFor, type PictureName } from "@/constants/pictures";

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
