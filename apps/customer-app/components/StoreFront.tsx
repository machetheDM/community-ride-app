import React from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { Awning } from "@/components/brand/Awning";
import { Badge, PressScale } from "@/components/ui";
import { headline } from "@/constants/fonts";
import { color, radius, space, type } from "@/constants/theme";
import { shortRands } from "@/lib/stores";

export interface StoreCardData {
  id: string;
  name: string;
  isOpen: boolean;
  deliveryFee: string | number;
  categories: { name: string }[];
}

/** A store in a list: its awning with the name painted under it, as a spaza has it. */
export function StoreFront({ store, onPress, stripes = 8, detail, style }: {
  store: StoreCardData;
  onPress: () => void;
  stripes?: number;
  /** One more fact under the front, such as "Min R50". */
  detail?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const facts = [store.categories[0]?.name, `delivery from ${shortRands(store.deliveryFee)}`, detail].filter(Boolean).join(" · ");
  return (
    <PressScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${store.name}, ${store.isOpen ? "open" : "closed"}. ${facts}`}
      style={style}
    >
      <View style={styles.front}>
        <Awning stripes={stripes} />
        <View style={styles.sign}>
          <Text style={styles.name} numberOfLines={2} maxFontSizeMultiplier={1.3}>{store.name}</Text>
          {store.isOpen ? null : <Badge label="Closed" tone="ink" />}
        </View>
      </View>
      <Text style={styles.facts} numberOfLines={1}>{facts}</Text>
    </PressScale>
  );
}

const styles = StyleSheet.create({
  front: { backgroundColor: color.brandSoft, borderRadius: radius.xl, overflow: "hidden", minHeight: 124 },
  sign: { paddingHorizontal: 14, paddingTop: 10, paddingBottom: space.md, gap: space.sm },
  name: { ...headline, fontSize: 20, lineHeight: 23, letterSpacing: -0.6, color: color.ink },
  facts: { ...type.caption, fontSize: 13, lineHeight: 18, marginTop: 6 },
});
