import React from "react";
import { StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { headline } from "@/constants/fonts";
import type { PictureName } from "@/constants/pictures";
import { color, space } from "@/constants/theme";
import { DeepGround } from "@/components/brand/DeepGround";
import { Picture } from "@/components/Picture";
import { useLightStatusBar } from "@/hooks/useStatusBar";
import { RoundButton } from "./OperatorKit";

/**
 * The green top of a page that is not home (Earnings, Event trips, an Errand Agent's list): a
 * small line, one large figure or heading, and an object. It is as tall as its own words, so large
 * text never runs off it.
 */
export function GreenTop({ label, title, detail, picture, onBack, right, small, children }: {
  label: string;
  title: string;
  detail?: string;
  picture?: PictureName;
  onBack?: () => void;
  right?: React.ReactNode;
  /** A heading in words rather than a figure. */
  small?: boolean;
  children?: React.ReactNode;
}) {
  const { width } = useWindowDimensions();
  const [height, setHeight] = React.useState(0);
  const dip = 56;
  useLightStatusBar();
  return (
    <View style={{ paddingBottom: dip / 2 + space.md }} onLayout={(e) => setHeight(e.nativeEvent.layout.height)}>
      {height > 0 ? <DeepGround width={width} edge={height - dip / 2 - space.md} dip={dip} /> : <View style={[StyleSheet.absoluteFill, { backgroundColor: color.deep }]} />}
      {onBack || right ? (
        <View style={styles.bar}>
          {onBack ? <RoundButton icon="chevron-back" label="Back" onPress={onBack} /> : <View />}
          {right}
        </View>
      ) : null}
      <View style={styles.row}>
        <View style={styles.words}>
          <Text style={styles.label} maxFontSizeMultiplier={1.3}>{label}</Text>
          <Text style={[styles.title, small && styles.titleSmall]} accessibilityRole="header" maxFontSizeMultiplier={1.1}>{title}</Text>
          {detail ? <Text style={styles.label} maxFontSizeMultiplier={1.3}>{detail}</Text> : null}
        </View>
        {picture ? <Picture name={picture} width={132} height={100} style={styles.picture}>{null}</Picture> : null}
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: space.xl, paddingTop: space.xs },
  row: { flexDirection: "row", alignItems: "flex-end", paddingLeft: space.xl + 4, paddingRight: space.md, paddingTop: space.lg },
  words: { flex: 1 },
  label: { fontSize: 15, lineHeight: 20, fontWeight: "600", color: color.brandSoft },
  title: { ...headline, fontSize: 52, lineHeight: 58, letterSpacing: -2.4, color: color.canvas },
  titleSmall: { fontSize: 36, lineHeight: 39, letterSpacing: -1.6, marginTop: 2 },
  picture: { marginBottom: -space.sm },
});
