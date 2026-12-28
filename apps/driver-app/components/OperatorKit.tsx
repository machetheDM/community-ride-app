import React, { useEffect, useRef } from "react";
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { BRAND } from "@/constants/brand";
import { headline } from "@/constants/fonts";
import type { PictureName } from "@/constants/pictures";
import { color, motion, radius, shadow, space, type } from "@/constants/theme";
import { DeepGround } from "@/components/brand/DeepGround";
import { KMark } from "@/components/brand/KMark";
import { homeLanding } from "@/components/brand/placement";
import { HomeVehicle } from "@/components/MovingVehicle";
import { Picture } from "@/components/Picture";
import { Banner, Button, PressScale, PulseDot, Rise, Skeleton, SlideUp } from "@/components/ui";
import { easeOut, nativeDriver, useReduceMotion } from "@/components/ui/Motion";

/**
 * The pieces the driver's and the rider's home share (the new look, the owner's choice, 28
 * December 2026): who is signed in, the online switch, today's money, a job on offer and the job
 * in hand. An operator glances at this screen between trips, so each piece answers one question
 * in large type: am I online, what did I make today, what is on offer, what does it pay.
 */
type IconName = React.ComponentProps<typeof Ionicons>["name"];

/** The deep green top of home. Everything on it is a child, so it scrolls away with the page. */
export function HomeTop({ children }: { children: React.ReactNode }) {
  const { width } = useWindowDimensions();
  const { top } = useSafeAreaInsets();
  const landing = homeLanding(top);
  const edge = landing.edge - top;
  return (
    <View style={{ minHeight: edge + landing.dip / 2 + 14 }}>
      <DeepGround width={width} edge={edge} dip={landing.dip} road />
      {children}
    </View>
  );
}

export function OperatorHeader({ name, detail, onHelp }: { name: string; detail: string; onHelp: () => void }) {
  return (
    <View style={styles.header}>
      <KMark size={52} label={BRAND} style={styles.mark} />
      <View style={{ flex: 1 }}>
        <Text style={styles.hello} accessibilityRole="header" numberOfLines={1} maxFontSizeMultiplier={1.3}>Hi {name}</Text>
        <Text style={styles.detail} numberOfLines={1} maxFontSizeMultiplier={1.3}>{detail}</Text>
      </View>
      <RoundButton icon="chatbubble-ellipses-outline" label="Help" onPress={onHelp} />
    </View>
  );
}

/** A white round button over the green ground or the map. */
export function RoundButton({ icon, label, onPress, testID }: { icon: IconName; label: string; onPress: () => void; testID?: string }) {
  return (
    <PressScale style={styles.round} onPress={onPress} accessibilityRole="button" accessibilityLabel={label} testID={testID}>
      <Ionicons name={icon} size={22} color={color.ink} />
    </PressScale>
  );
}

const KNOB = 54;
const GAP = 7;

/**
 * The one big decision on the home screen: a switch across the whole width whose round button
 * travels to the other side and lights up. It moves on the press and goes back if the server
 * refuses; `busy` stops a second press.
 */
export function OnlineSwitch({ online, busy, onToggle, onlineHint }: {
  online: boolean;
  busy: boolean;
  onToggle: (next: boolean) => void;
  /** What being online does: "Ride requests show below". */
  onlineHint: string;
}) {
  const { width } = useWindowDimensions();
  const reduce = useReduceMotion();
  // Where it is going: a press moves it at once, and a refusal brings it back.
  const shown = busy ? !online : online;
  const across = width - 2 * space.xl - KNOB - 2 * GAP;
  const at = useRef(new Animated.Value(shown ? 1 : 0)).current;
  useEffect(() => {
    const to = shown ? 1 : 0;
    if (reduce) { at.setValue(to); return; }
    const move = Animated.timing(at, { toValue: to, duration: motion.slow, easing: easeOut, useNativeDriver: nativeDriver });
    move.start();
    return () => move.stop();
  }, [at, shown, reduce]);
  const slide = at.interpolate({ inputRange: [0, 1], outputRange: [0, across] });
  const words = at.interpolate({ inputRange: [0, 1], outputRange: [0, 24 - KNOB - 2 * GAP - space.sm] });
  return (
    <Pressable
      style={styles.switch}
      onPress={() => onToggle(!online)}
      disabled={busy}
      accessibilityRole="switch"
      accessibilityLabel={online ? "You are online" : "You are offline"}
      accessibilityHint={online ? "Press to stop getting work" : "Press to start getting work"}
      accessibilityState={{ checked: online, disabled: busy, busy }}
      testID={online ? "go-offline" : "go-online"}
    >
      {/* Two grounds, one fading over the other: a colour cannot be animated on the native thread. */}
      <Animated.View style={[StyleSheet.absoluteFill, styles.switchOn, { opacity: at }]} />
      <Animated.View style={[styles.switchText, { transform: [{ translateX: words }] }]} accessibilityLiveRegion="polite">
        <Text style={styles.switchTitle} numberOfLines={1} maxFontSizeMultiplier={1.15}>{shown ? "You are online" : "You are offline"}</Text>
        <Text style={styles.switchHint} numberOfLines={1} maxFontSizeMultiplier={1.15}>{shown ? onlineHint : "Tap to start getting work"}</Text>
      </Animated.View>
      <Animated.View style={[styles.knob, { transform: [{ translateX: slide }] }]}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.knobOn, { opacity: at }]} />
        {busy ? <ActivityIndicator color={color.ink} /> : <Ionicons name="power" size={25} color={color.ink} />}
      </Animated.View>
    </Pressable>
  );
}

/** Today's figure from the server, beside the person's own kind of vehicle. */
export function TodayHero({ figure, detail, picture, resting }: { figure: string; detail: string; picture: PictureName; resting: boolean }) {
  return (
    <View style={styles.hero}>
      <View style={styles.heroText} accessible accessibilityLabel={`Today ${figure}, ${detail}`}>
        <Text style={styles.heroLabel} maxFontSizeMultiplier={1.2}>Today</Text>
        <Text style={styles.heroFigure} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.1}>{figure}</Text>
        <Text style={styles.heroLabel} numberOfLines={1} maxFontSizeMultiplier={1.2}>{detail}</Text>
      </View>
      <HomeVehicle picture={picture} on={!resting} width={176} height={132} />
    </View>
  );
}

/** A heading with a count on the right: "Ride requests", "2 near you". */
export function WorkHeading({ title, aside }: { title: string; aside?: string }) {
  return (
    <View style={styles.heading}>
      <Text style={styles.headingText} accessibilityRole="header">{title}</Text>
      {aside ? <Text style={styles.aside}>{aside}</Text> : null}
    </View>
  );
}

export interface Stop { label: string; text: string }

/** Where from and where to, joined by the route. */
export function StopLine({ stops }: { stops: [Stop, Stop] }) {
  return (
    <View style={styles.stops}>
      {stops.map((stop, i) => (
        <View key={stop.label} style={styles.stop} accessible accessibilityLabel={`${stop.label}: ${stop.text}`}>
          {/* From this dot to the next one, however many lines the place takes. */}
          {i === 0 ? <View style={styles.stopLine} /> : null}
          <View style={[styles.stopDot, i === 1 && styles.stopEnd]}><View style={styles.stopEye} /></View>
          <View style={{ flex: 1 }}>
            <Text style={styles.stopLabel}>{stop.label}</Text>
            <Text style={styles.stopText} numberOfLines={2}>{stop.text}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

export interface Fact { text: string; icon?: IconName; good?: boolean }

export function Facts({ facts }: { facts: Fact[] }) {
  return (
    <View style={styles.facts}>
      {facts.map((f) => (
        <View key={f.text} style={[styles.fact, f.good && styles.factGood]}>
          {f.icon ? <Ionicons name={f.icon} size={15} color={color.ink} /> : null}
          <Text style={[styles.factText, f.good && { color: color.brandStrong }]}>{f.text}</Text>
        </View>
      ))}
    </View>
  );
}

interface JobCardProps {
  /** Top line: "1.2 km to pickup", "Mama's Kitchen". */
  title: string;
  subtitle?: string;
  /** What it pays, as the server sent it. */
  amount: string;
  stops: [Stop, Stop];
  facts?: Fact[];
  action?: { title: string; onPress: () => void; loading?: boolean; disabled?: boolean };
  children?: React.ReactNode;
  index?: number;
  testID?: string;
}

/** A job on offer: what it pays, where from and to, and one button to take it. */
export function JobCard({ title, subtitle, amount, stops, facts, action, children, index = 0, testID }: JobCardProps) {
  return (
    <Rise index={Math.min(index, 5)} style={styles.job}>
      <View style={styles.jobTop}>
        <View style={{ flex: 1 }}>
          <Text style={styles.jobTitle} numberOfLines={2}>{title}</Text>
          {subtitle ? <Text style={styles.jobSub} numberOfLines={1}>{subtitle}</Text> : null}
        </View>
        <Text style={styles.jobAmount} accessibilityLabel={`Pays ${amount}`} maxFontSizeMultiplier={1.2}>{amount}</Text>
      </View>
      <StopLine stops={stops} />
      {facts && facts.length > 0 ? <Facts facts={facts} /> : null}
      {action ? <Button testID={testID} title={action.title} onPress={action.onPress} loading={action.loading} disabled={action.disabled} style={styles.jobButton} /> : null}
      {children}
    </Rise>
  );
}

/** The job in hand, on ink so it cannot be missed. */
export function CurrentJob({ stage, title, detail, amount, onPress }: { stage: string; title: string; detail: string; amount?: string; onPress: () => void }) {
  return (
    <SlideUp>
      <PressScale style={styles.current} onPress={onPress} accessibilityRole="button" accessibilityLabel={`${stage}. ${title}. Open the job.`} testID="current-job">
        <View style={styles.currentTop}>
          <PulseDot tone="live" />
          <Text style={styles.currentStage}>{stage}</Text>
          {amount ? <Text style={styles.currentAmount}>{amount}</Text> : null}
        </View>
        <Text style={styles.currentTitle} numberOfLines={1}>{title}</Text>
        <View style={styles.currentBottom}>
          <Text style={styles.currentDetail} numberOfLines={2}>{detail}</Text>
          <View style={styles.currentGo}><Ionicons name="arrow-forward" size={20} color={color.ink} /></View>
        </View>
      </PressScale>
    </SlideUp>
  );
}

/** Nothing to take: offline, or online with nothing waiting. A picture and one plain sentence. */
export function Quiet({ picture, title, body }: { picture: PictureName; title: string; body: string }) {
  return (
    <Rise style={styles.quiet}>
      <Picture name={picture} width={150} height={96}>{null}</Picture>
      <Text style={styles.quietTitle}>{title}</Text>
      <Text style={styles.quietBody}>{body}</Text>
    </Rise>
  );
}

/** A note that needs reading under the green top: not approved yet, no location. */
export function HomeNote({ title, body }: { title: string; body: string }) {
  return <Banner tone="warn" title={title} body={body} style={styles.note} />;
}

/** The home screen's shape while it loads. */
export function HomeSkeleton() {
  return (
    <View accessibilityLabel="Loading" accessibilityRole="progressbar">
      <HomeTop><View style={styles.header}><KMark size={52} style={styles.mark} /></View></HomeTop>
      <View style={{ padding: space.xl, gap: space.md }}>
        <Skeleton width="45%" height={24} />
        <Skeleton height={230} rounded={radius.xl} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: space.xl, paddingTop: 2, minHeight: 54 },
  mark: { marginLeft: -6, marginRight: -4 },
  hello: { ...headline, fontSize: 21, lineHeight: 26, letterSpacing: -0.5, color: color.canvas },
  detail: { fontSize: 13.5, lineHeight: 18, color: color.brandSoft },
  round: { width: 46, height: 46, borderRadius: radius.pill, backgroundColor: color.canvas, alignItems: "center", justifyContent: "center", ...shadow.card },

  switch: {
    marginHorizontal: space.xl, marginTop: space.lg, height: KNOB + 2 * GAP, borderRadius: radius.pill, overflow: "hidden",
    backgroundColor: color.deep, borderWidth: 2, borderColor: color.brand, justifyContent: "center",
  },
  switchOn: { backgroundColor: color.brand },
  switchText: { position: "absolute", left: GAP + KNOB + space.md, right: space.xl },
  switchTitle: { fontSize: 17, lineHeight: 22, fontWeight: "800", color: color.canvas },
  switchHint: { fontSize: 13, lineHeight: 18, color: color.brandSoft },
  knob: {
    position: "absolute", left: GAP - 2, width: KNOB, height: KNOB, borderRadius: radius.pill, overflow: "hidden",
    backgroundColor: color.canvas, alignItems: "center", justifyContent: "center",
  },
  knobOn: { backgroundColor: color.live },

  hero: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", paddingLeft: space.xl + 4, paddingRight: space.sm, marginTop: space.xs, height: 146 },
  heroText: { flex: 1, alignSelf: "flex-start", marginTop: space.lg },
  heroLabel: { fontSize: 14, lineHeight: 19, fontWeight: "600", color: color.brandSoft },
  heroFigure: { ...headline, fontSize: 38, lineHeight: 44, letterSpacing: -1.6, color: color.canvas },

  heading: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: space.md, paddingHorizontal: space.xl, marginTop: space.md, marginBottom: space.md },
  headingText: { ...headline, fontSize: 21, lineHeight: 27, letterSpacing: -0.5, color: color.ink, flexShrink: 1 },
  aside: { ...type.label, fontSize: 14 },

  job: { marginHorizontal: space.xl, marginBottom: space.md, padding: 18, borderRadius: 28, backgroundColor: color.canvas, ...shadow.card },
  jobTop: { flexDirection: "row", alignItems: "flex-start", gap: space.md },
  jobTitle: { ...headline, fontSize: 18, lineHeight: 23, letterSpacing: -0.4, color: color.ink },
  jobSub: { fontSize: 13.5, lineHeight: 18, color: color.muted, marginTop: 1 },
  jobAmount: { ...headline, fontSize: 28, lineHeight: 32, letterSpacing: -1.2, color: color.ink },
  jobButton: { height: 56 },

  stops: { marginTop: 14, marginBottom: 14, gap: space.md },
  stopLine: { position: "absolute", left: 7.5, top: 20, bottom: -(space.md + 14), width: 4, borderRadius: 2, backgroundColor: color.live },
  stop: { flexDirection: "row", gap: 15 },
  stopDot: { width: 19, height: 19, borderRadius: 10, marginTop: 9, backgroundColor: color.deep, alignItems: "center", justifyContent: "center" },
  stopEnd: { backgroundColor: color.pin },
  stopEye: { width: 8, height: 8, borderRadius: 4, backgroundColor: color.canvas },
  stopLabel: { fontSize: 12.5, lineHeight: 16, fontWeight: "600", color: color.muted },
  stopText: { fontSize: 16, lineHeight: 21, fontWeight: "700", color: color.ink },

  facts: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginBottom: 14 },
  fact: { flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: color.sunken, borderRadius: radius.pill, paddingHorizontal: 11, paddingVertical: 6 },
  factGood: { backgroundColor: color.brandSoft },
  factText: { fontSize: 13, lineHeight: 17, fontWeight: "600", color: color.ink },

  current: { marginHorizontal: space.xl, marginBottom: space.md, padding: space.xl, borderRadius: 28, backgroundColor: color.ink, gap: space.sm, ...shadow.float },
  currentTop: { flexDirection: "row", alignItems: "center", gap: space.md },
  currentStage: { flex: 1, fontSize: 14, fontWeight: "700", color: color.live },
  currentAmount: { ...headline, fontSize: 20, lineHeight: 25, letterSpacing: -0.6, color: color.onInk },
  currentTitle: { ...headline, fontSize: 25, lineHeight: 31, letterSpacing: -0.9, color: color.onInk },
  currentBottom: { flexDirection: "row", alignItems: "center", gap: space.md },
  currentDetail: { flex: 1, fontSize: 14, lineHeight: 19, color: color.onInkMuted },
  currentGo: { width: 44, height: 44, borderRadius: radius.pill, backgroundColor: color.live, alignItems: "center", justifyContent: "center" },

  quiet: { marginHorizontal: space.xl, padding: space.xl, paddingTop: 22, borderRadius: 28, backgroundColor: color.canvas, alignItems: "center", ...shadow.card },
  quietTitle: { ...headline, fontSize: 19, lineHeight: 25, letterSpacing: -0.5, color: color.ink, textAlign: "center", marginTop: space.sm },
  quietBody: { ...type.body, textAlign: "center", marginTop: 3 },
  note: { marginHorizontal: space.xl, marginBottom: space.md },
});
