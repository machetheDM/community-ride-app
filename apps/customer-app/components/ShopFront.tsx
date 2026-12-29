import React, { useState } from "react";
import { Animated, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { PageGround } from "@/components/brand/PageGround";
import { Awning } from "@/components/brand/Awning";
import { Picture } from "@/components/Picture";
import { useStay } from "@/components/ui";
import { headline } from "@/constants/fonts";
import type { PictureName } from "@/constants/pictures";
import { color, radius, shadow, space, type } from "@/constants/theme";

/** The awning under the clock: a straight part and its scallops. */
const ROOF = 34;
const SCALLOP = 16;
export const BACK = 46;

/** Where things sit under the awning: `edge` is the bottom of its scallops, `back` the top of the back button. */
export function useShopFront() {
  const { top } = useSafeAreaInsets();
  const edge = top + ROOF + SCALLOP;
  return { edge, back: edge + space.md };
}

/**
 * The top of a place that sells (the owner's choice, 22 December 2026): the name is the sign,
 * painted on the green front under the awning, with a few facts in white. A store, the Errand
 * Agent and the pharmacy share it; the last two have an object of their own (`picture`) beside the
 * facts, never on a store, which shows its own photos. `ShopRoof`, drawn last, is the awning and the way back.
 */
export function ShopFront({ name, about, picture, children }: { name: string; about?: string | null; picture?: PictureName; children?: React.ReactNode }) {
  const { back } = useShopFront();
  return (
    <View style={[styles.front, { paddingTop: back }]}>
      <View style={styles.sign}>
        <Text style={styles.name} accessibilityRole="header" numberOfLines={3} adjustsFontSizeToFit minimumFontScale={0.6} maxFontSizeMultiplier={1.2}>
          {name}
        </Text>
        {about ? <Text style={styles.about}>{about}</Text> : null}
      </View>
      {picture ? (
        <View style={styles.pictured}>
          <View style={[styles.facts, styles.beside]}>{children}</View>
          <Picture name={picture} width={116} height={87}>{null}</Picture>
        </View>
      ) : children ? <View style={styles.facts}>{children}</View> : null}
    </View>
  );
}

/**
 * A form behind a shop front (the Errand Agent, the pharmacy). Once the green front has scrolled away
 * a plain strip stands behind the back button, so the button never covers the form's own words.
 */
export function ShopPage({ name, about, picture, facts, onBack, children }: { name: string; about?: string | null; picture?: PictureName; facts?: React.ReactNode; onBack: () => void; children: React.ReactNode }) {
  const { back } = useShopFront();
  const strip = back + BACK + space.sm;
  const [front, setFront] = useState(0);
  const stay = useStay(front, strip, 0);
  return (
    <View style={styles.page}>
      <PageGround scene="shops" />
      <Animated.ScrollView
        onScroll={stay.onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={styles.pageContent}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        <View onLayout={(e) => setFront(e.nativeEvent.layout.height)}>
          <ShopFront name={name} about={about} picture={picture}>{facts}</ShopFront>
        </View>
        {children}
      </Animated.ScrollView>
      {front > 0 ? <Animated.View style={[styles.strip, { height: strip }, stay.ground]} pointerEvents="none" /> : null}
      <ShopRoof onBack={onBack} />
    </View>
  );
}

/** The awning over the top of the screen, with the shop's roof behind the clock, and the back button. The page slides under it. */
export function ShopRoof({ onBack }: { onBack: () => void }) {
  const { top } = useSafeAreaInsets();
  const { back } = useShopFront();
  return (
    <>
      <View style={styles.roof} pointerEvents="none">
        <View style={{ height: top, backgroundColor: color.brandStrong }} />
        <Awning stripes={10} height={ROOF} drop={SCALLOP} />
      </View>
      <Pressable
        style={({ pressed }) => [styles.back, { top: back }, pressed && { transform: [{ scale: 0.94 }] }]}
        onPress={onBack}
        accessibilityRole="button"
        accessibilityLabel="Back"
      >
        <Ionicons name="chevron-back" size={22} color={color.ink} />
      </Pressable>
    </>
  );
}

export function Fact({ icon, text, spoken }: { icon: React.ComponentProps<typeof Ionicons>["name"]; text: string; spoken?: string }) {
  return (
    <View style={styles.fact} accessible accessibilityLabel={spoken ?? text}>
      <Ionicons name={icon} size={16} color={color.ink} />
      <Text style={styles.factText} maxFontSizeMultiplier={1.3}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.surface },
  pageContent: { paddingBottom: space.xxxl },
  strip: { position: "absolute", top: 0, left: 0, right: 0, backgroundColor: color.surface },
  front: { backgroundColor: color.brand, borderBottomLeftRadius: 36, borderBottomRightRadius: 36, paddingBottom: space.xl },
  roof: { position: "absolute", top: 0, left: 0, right: 0 },
  back: {
    position: "absolute", left: 18, width: BACK, height: BACK, borderRadius: radius.pill, backgroundColor: color.canvas,
    alignItems: "center", justifyContent: "center", ...shadow.float,
  },
  sign: { paddingLeft: 82, paddingRight: space.xl, minHeight: BACK },
  name: { ...headline, fontSize: 42, lineHeight: 41, letterSpacing: -1.9, color: color.canvas },
  about: { ...type.body, color: color.canvas, marginTop: 10 },
  facts: { flexDirection: "row", flexWrap: "wrap", gap: 7, paddingHorizontal: space.xl, marginTop: space.lg },
  pictured: { flexDirection: "row", alignItems: "flex-end", gap: space.sm, paddingHorizontal: space.xl, marginTop: space.md },
  beside: { flex: 1, paddingHorizontal: 0, marginTop: 0 },
  fact: { flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: color.canvas, borderRadius: radius.pill, paddingVertical: 7, paddingLeft: 9, paddingRight: 11 },
  factText: { flexShrink: 1, fontSize: 12.5, lineHeight: 17, fontWeight: "600", color: color.ink },
});
