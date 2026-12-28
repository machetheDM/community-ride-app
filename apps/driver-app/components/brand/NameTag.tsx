import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { color, radius } from "@/constants/theme";

/** The word beside the name that says whose app this is: "Driver" (the owner's choice, 28 December 2026). White is 8.8:1 on it. */
export function NameTag({ text }: { text: string }) {
  return (
    <View style={styles.tag}>
      <Text style={styles.text} maxFontSizeMultiplier={1.2}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tag: { backgroundColor: color.brandStrong, borderRadius: radius.pill, paddingHorizontal: 11, paddingVertical: 4 },
  text: { fontSize: 13, lineHeight: 17, fontWeight: "700", color: color.canvas },
});
