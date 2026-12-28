import React, { useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View, useWindowDimensions, type StyleProp, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { headline } from "@/constants/fonts";
import type { PictureName } from "@/constants/pictures";
import { color, radius, shadow, space, type } from "@/constants/theme";
import { DeepGround } from "@/components/brand/DeepGround";
import { Landing, StripRider, STRIP_ROOM } from "@/components/MovingVehicle";
import { Picture } from "@/components/Picture";
import { PressScale, Rise, RouteFill, SlideUp } from "@/components/ui";
import { useLightStatusBar } from "@/hooks/useStatusBar";
import { RoundButton } from "./OperatorKit";

/**
 * The job in hand (the new look, the owner's choice, 28 December 2026), shared by a ride and a
 * delivery: the map stays open above, and a sheet below says where you are, who to find, what to
 * collect and the one next step.
 */

/**
 * The map and its sheet. The map takes what the sheet leaves, so the route is never hidden under
 * it. `footer` is the next step: always in view, however long the sheet's own words are.
 */
export function JobScreen({ map, onBack, onDirections, footer, tall, children }: {
  map: React.ReactNode;
  onBack: () => void;
  onDirections?: () => void;
  footer?: React.ReactNode;
  /** The sheet needs most of the screen: the code's keypad. */
  tall?: boolean;
  children: React.ReactNode;
}) {
  const { top, bottom } = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  return (
    <View style={styles.screen}>
      <View style={styles.map}>{map}</View>
      <View style={[styles.mapBar, { top: top + space.sm }]} pointerEvents="box-none">
        <RoundButton icon="chevron-back" label="Back" onPress={onBack} />
        {onDirections ? (
          <PressScale style={styles.directions} onPress={onDirections} accessibilityRole="button" accessibilityLabel="Directions in your maps app" testID="directions">
            <Ionicons name="navigate" size={18} color={color.ink} />
            <Text style={styles.directionsText} maxFontSizeMultiplier={1.2}>Directions</Text>
          </PressScale>
        ) : null}
      </View>
      <SlideUp distance={120} style={{ maxHeight: Math.round(height * (tall ? 0.82 : 0.66)), marginTop: -30 }}>
        <View style={[styles.sheet, { paddingBottom: Math.max(bottom, space.lg) + space.xs }]}>
          <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={styles.sheetBody} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
          {footer ? <View style={styles.footer}>{footer}</View> : null}
        </View>
      </SlideUp>
    </View>
  );
}

/** Three stops on one line: the ones behind you filled, the one you are on ringed in live green, and the car or the parcel over it. */
export function StopStrip({ stops, at, picture }: { stops: [string, string, string]; at: 0 | 1 | 2; picture: PictureName }) {
  const [width, setWidth] = useState(0);
  return (
    <View style={styles.strip} accessible accessibilityLabel={`Step ${at + 1} of 3: ${stops[at]}`}>
      <View style={{ height: STRIP_ROOM }} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
        <StripRider picture={picture} at={at} track={width - 34} />
      </View>
      <View style={styles.stripRow}>
        {stops.map((stop, i) => (
          <React.Fragment key={stop}>
            {i > 0 ? <RouteFill on={at >= i} style={styles.stripLine} /> : null}
            <View style={[styles.stripRing, i === at && styles.stripRingNow]}>
              <View style={[styles.stripDot, i < at && styles.stripDone, i === at && styles.stripNow]} />
            </View>
          </React.Fragment>
        ))}
      </View>
      <View style={styles.stripWords}>
        {stops.map((stop, i) => (
          <Text key={stop} style={[styles.stripWord, { textAlign: i === 0 ? "left" : i === 1 ? "center" : "right" }, i === at && { color: color.ink }]} numberOfLines={1} maxFontSizeMultiplier={1.2}>
            {stop}
          </Text>
        ))}
      </View>
    </View>
  );
}

export function JobHeading({ title, detail }: { title: string; detail?: string }) {
  return (
    <View accessibilityLiveRegion="polite">
      <Text style={styles.title} accessibilityRole="header" maxFontSizeMultiplier={1.2}>{title}</Text>
      {detail ? <Text style={styles.detail}>{detail}</Text> : null}
    </View>
  );
}

/** Who or what to look for: a person with a call button, or the parcel. The number is dialled, never shown (R11). */
export function JobPerson({ name, detail, onCall, picture }: { name: string; detail?: string; /** Only while the server sends a number to dial. The number itself never reaches this row. */ onCall?: () => void; picture?: PictureName }) {
  return (
    <View style={styles.person}>
      {picture ? <Picture name={picture} width={56} height={50}>{null}</Picture> : (
        <View style={styles.initial}><Text style={styles.initialText}>{name.charAt(0).toUpperCase()}</Text></View>
      )}
      <View style={{ flex: 1 }}>
        <Text style={styles.personName} numberOfLines={1}>{name}</Text>
        {detail ? <Text style={styles.personDetail} numberOfLines={3}>{detail}</Text> : null}
      </View>
      {onCall ? <RoundButton icon="call" label={`Call ${name}`} onPress={onCall} /> : null}
    </View>
  );
}

/** What the customer wrote about the place: the gate, the church beside it. */
export function DoorNote({ text }: { text: string }) {
  return (
    <View style={styles.note} accessible accessibilityLabel={`Note: ${text}`}>
      <Ionicons name="home-outline" size={18} color={color.ink} />
      <Text style={styles.noteText}>{text}</Text>
    </View>
  );
}

export function CashLine({ label, detail, amount }: { label: string; detail?: string; amount: string }) {
  return (
    <View style={styles.cash} accessible accessibilityLabel={`${label}: ${amount}`}>
      <View style={{ flex: 1 }}>
        <Text style={styles.cashLabel}>{label}</Text>
        {detail ? <Text style={styles.cashDetail}>{detail}</Text> : null}
      </View>
      <Text style={styles.cashAmount} maxFontSizeMultiplier={1.2}>{amount}</Text>
    </View>
  );
}

/** The one next step: black, with a live green end. White on the green ground. */
export function GoButton({ title, icon = "arrow-forward", onPress, loading, disabled, light, testID, style }: {
  title: string;
  icon?: React.ComponentProps<typeof Ionicons>["name"];
  onPress: () => void;
  loading?: boolean;
  disabled?: boolean;
  light?: boolean;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const off = Boolean(disabled || loading);
  const ink = light ? color.ink : color.onInk;
  return (
    <PressScale
      style={[styles.go, light && { backgroundColor: color.canvas }, disabled && styles.goOff, style]}
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: off, busy: Boolean(loading) }}
      testID={testID}
    >
      {loading ? <ActivityIndicator color={ink} /> : (
        <>
          <Text style={[styles.goText, { color: disabled ? color.muted : ink }]} numberOfLines={1} maxFontSizeMultiplier={1.2}>{title}</Text>
          {disabled ? null : <View style={styles.goEnd}><Ionicons name={icon} size={20} color={color.ink} /></View>}
        </>
      )}
    </PressScale>
  );
}

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "back"];

/** Four digits and their keys. Our own keys, so the phone's keyboard never covers the step it is for. */
export function CodePad({ code, onChange }: { code: string; onChange: (code: string) => void }) {
  return (
    <View>
      <View style={styles.code} accessible accessibilityLabel={code ? `${code.length} of 4 digits typed` : "No digits typed yet"} testID="handover-code">
        {[0, 1, 2, 3].map((i) => (
          <View key={i} style={[styles.digit, i === code.length && styles.digitNow]}><Text style={styles.digitText} maxFontSizeMultiplier={1.1}>{code[i] ?? ""}</Text></View>
        ))}
      </View>
      <View style={styles.pad}>
        {KEYS.map((key) => (key === "" ? <View key="gap" style={styles.key} /> : (
          <PressScale
            key={key}
            containerStyle={styles.keyBox}
            style={[styles.key, styles.keyFace]}
            onPress={() => onChange(key === "back" ? code.slice(0, -1) : (code + key).slice(0, 4))}
            accessibilityRole="button"
            accessibilityLabel={key === "back" ? "Delete" : key}
            testID={`key-${key}`}
          >
            {key === "back" ? <Ionicons name="backspace-outline" size={22} color={color.ink} /> : <Text style={styles.keyText} maxFontSizeMultiplier={1.2}>{key}</Text>}
          </PressScale>
        )))}
      </View>
    </View>
  );
}

/** The end of a job, on the green ground: what came in, what is ours, what they keep. Every amount is the server's. */
export function DoneScreen({ picture, title, detail, rows, action, onAction, children }: {
  picture?: PictureName;
  title: string;
  detail: string;
  /** The last row is the answer. */
  rows: { label: string; value: string }[];
  action: string;
  onAction: () => void;
  children?: React.ReactNode;
}) {
  const { width, height } = useWindowDimensions();
  const { top, bottom } = useSafeAreaInsets();
  useLightStatusBar();
  return (
    <View style={styles.done}>
      <DeepGround width={width} edge={height + 40} />
      <ScrollView contentContainerStyle={[styles.doneBody, { paddingTop: top + space.xxxl, paddingBottom: Math.max(bottom, space.xl) + space.sm }]} showsVerticalScrollIndicator={false}>
        {picture ? <Landing><Picture name={picture} width={216} height={162}>{null}</Picture></Landing> : null}
        <Rise index={1}>
          <Text style={styles.doneTitle} accessibilityRole="header" accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.1}>{title}</Text>
          <Text style={styles.doneDetail}>{detail}</Text>
        </Rise>
        {rows.length > 0 ? (
          <Rise index={3} style={styles.sums}>
            {rows.map((row, i) => {
              const last = i === rows.length - 1 && i > 0;
              return (
                <View key={row.label} style={[styles.sum, last && styles.sumLast]} accessible accessibilityLabel={`${row.label}: ${row.value}`}>
                  <Text style={[styles.sumText, { flex: 1 }, last && styles.sumStrong]}>{row.label}</Text>
                  <Text style={[styles.sumText, styles.sumValue, last && styles.sumStrong]}>{row.value}</Text>
                </View>
              );
            })}
          </Rise>
        ) : null}
        <GoButton title={action} onPress={onAction} light testID="job-done" />
        {children}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.sunken },
  map: { flex: 1, minHeight: 120 },
  mapBar: { position: "absolute", left: 18, right: 18, flexDirection: "row", justifyContent: "space-between" },
  directions: { flexDirection: "row", alignItems: "center", gap: 7, height: 46, paddingHorizontal: 18, borderRadius: radius.pill, backgroundColor: color.canvas, ...shadow.float },
  directionsText: { fontSize: 15, fontWeight: "700", color: color.ink },
  sheet: { flexShrink: 1, backgroundColor: color.canvas, borderTopLeftRadius: 34, borderTopRightRadius: 34, ...shadow.float },
  sheetBody: { paddingHorizontal: space.xl, paddingTop: space.xl, paddingBottom: space.md, gap: space.md },
  footer: { paddingHorizontal: space.xl, paddingTop: space.xs, gap: space.xs },

  strip: { marginBottom: space.xs, paddingHorizontal: space.sm },
  stripRow: { flexDirection: "row", alignItems: "center" },
  stripRing: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  stripRingNow: { backgroundColor: color.live },
  stripDot: { width: 22, height: 22, borderRadius: 11, borderWidth: 5, borderColor: color.lineStrong, backgroundColor: color.canvas },
  stripDone: { borderColor: color.brand },
  stripNow: { borderColor: color.deep },
  stripLine: { flex: 1, height: 6, borderRadius: 3, backgroundColor: color.line },
  stripWords: { flexDirection: "row", marginTop: space.xs },
  stripWord: { flex: 1, fontSize: 13, lineHeight: 17, fontWeight: "600", color: color.muted },

  title: { ...headline, fontSize: 28, lineHeight: 33, letterSpacing: -1.1, color: color.ink },
  detail: { ...type.body, marginTop: 2 },
  person: { flexDirection: "row", alignItems: "center", gap: space.md, padding: space.md, borderRadius: 22, backgroundColor: color.surface },
  initial: { width: 48, height: 48, borderRadius: 24, backgroundColor: color.brandSoft, alignItems: "center", justifyContent: "center" },
  initialText: { fontSize: 19, fontWeight: "800", color: color.brandStrong },
  personName: { fontSize: 16, lineHeight: 21, fontWeight: "700", color: color.ink },
  personDetail: { fontSize: 13.5, lineHeight: 18, color: color.muted },
  note: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: 14, paddingVertical: 11, borderRadius: radius.lg, backgroundColor: color.warnSoft },
  noteText: { flex: 1, fontSize: 14.5, lineHeight: 20, fontWeight: "600", color: color.ink },
  cash: { flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: space.xs },
  cashLabel: { fontSize: 15, lineHeight: 20, color: color.ink },
  cashDetail: { fontSize: 13, lineHeight: 18, color: color.muted },
  cashAmount: { ...headline, fontSize: 21, lineHeight: 26, letterSpacing: -0.7, color: color.ink },

  go: { height: 58, borderRadius: radius.pill, backgroundColor: color.ink, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10, paddingHorizontal: space.xl },
  goOff: { backgroundColor: color.sunken },
  goText: { fontSize: 17, fontWeight: "700" },
  goEnd: { width: 36, height: 36, borderRadius: radius.pill, backgroundColor: color.live, alignItems: "center", justifyContent: "center" },

  code: { flexDirection: "row", gap: 10, marginBottom: space.md },
  digit: { flex: 1, height: 62, borderRadius: 20, backgroundColor: color.surface, borderWidth: 3, borderColor: color.surface, alignItems: "center", justifyContent: "center" },
  digitNow: { borderColor: color.ink },
  digitText: { ...headline, fontSize: 30, lineHeight: 36, color: color.ink },
  pad: { flexDirection: "row", flexWrap: "wrap", marginHorizontal: -3.5 },
  keyBox: { width: "33.333%", padding: 3.5 },
  key: { width: "33.333%", height: 48 },
  keyFace: { width: "100%", borderRadius: 14, backgroundColor: color.surface, alignItems: "center", justifyContent: "center" },
  keyText: { fontSize: 21, fontWeight: "600", color: color.ink },

  done: { flex: 1, backgroundColor: color.deep },
  doneBody: { paddingHorizontal: 26, gap: space.xl, flexGrow: 1 },
  doneTitle: { ...headline, fontSize: 44, lineHeight: 50, letterSpacing: -2, color: color.canvas, textAlign: "center" },
  doneDetail: { ...type.body, color: color.brandSoft, textAlign: "center", marginTop: 4 },
  sums: { backgroundColor: color.brandStrong, borderRadius: 26, paddingHorizontal: space.xl, paddingVertical: space.md },
  sum: { flexDirection: "row", alignItems: "center", gap: space.md, paddingVertical: space.sm },
  sumLast: { borderTopWidth: 1, borderTopColor: color.brand, marginTop: space.xs, paddingTop: space.md },
  sumText: { fontSize: 16, lineHeight: 21, color: color.canvas },
  sumValue: { fontVariant: ["tabular-nums"], fontWeight: "600" },
  sumStrong: { fontSize: 18, lineHeight: 24, fontWeight: "800" },
});
