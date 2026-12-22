import React from "react";
import { View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { BRAND } from "@/constants/brand";
import { color } from "@/constants/theme";
import { WORD_BOX, WORD_DOT, WORD_LETTERS } from "./wordmark-path";

/** The name as drawn outlines, so it never waits for a font. White with a live green dot, for the deep ground. */
export function Wordmark({ height = 21 }: { height?: number }) {
  const width = (height * WORD_BOX.width) / WORD_BOX.height;
  return (
    <View style={{ width, height }} accessible accessibilityRole="image" accessibilityLabel={BRAND}>
      <Svg width={width} height={height} viewBox={`${WORD_BOX.x} ${WORD_BOX.y} ${WORD_BOX.width} ${WORD_BOX.height}`}>
        <Path d={WORD_LETTERS} fill={color.canvas} />
        <Path d={WORD_DOT} fill={color.live} fillRule="evenodd" />
      </Svg>
    </View>
  );
}
