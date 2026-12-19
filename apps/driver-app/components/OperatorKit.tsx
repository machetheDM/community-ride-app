import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { color, radius, shadow, size, space, type } from "@/constants/theme";
import { Badge, Banner, Button, FadeIn, PulseDot, Rise, RouteCard, Skeleton, SlideUp } from "@/components/ui";

/**
 * The pieces the driver's and the rider's home share: who is signed in, the online switch,
 * a job on offer and the job in hand. An operator glances at this screen between trips, so
 * each piece answers one question in large type: am I online, what is on offer, what pays.
 */

export function OperatorHeader({ name, detail, onProfile }: { name: string; detail: string; onProfile: () => void }) {
  return (
    <View style={styles.header}>
      <View style={{ flex: 1 }}>
        <Text style={type.title} accessibilityRole="header">Hi, {name}</Text>
        <Text style={[type.body, { color: color.muted }]} numberOfLines={1}>{detail}</Text>
      </View>
      <Pressable style={styles.avatar} onPress={onProfile} accessibilityRole="button" accessibilityLabel="Your profile">
        <Text style={styles.avatarText}>{name.charAt(0).toUpperCase()}</Text>
      </Pressable>
    </View>
  );
}

interface OnlineSwitchProps {
  online: boolean;
  busy: boolean;
  onToggle: (next: boolean) => void;
  /** What going online does, under the button: "Ride requests near you appear here". */
  offlineHint: string;
  onlineHint: string;
  /** A problem with the phone's location, from useReportPosition. */
  locationNote?: string | null;
}

/** The one big decision on the home screen. Offline: an ink button. Online: a live card. */
export function OnlineSwitch({ online, busy, onToggle, offlineHint, onlineHint, locationNote }: OnlineSwitchProps) {
  return (
    <View style={styles.switchWrap}>
      {online ? (
        <FadeIn>
          <View style={styles.onlineCard} accessibilityLiveRegion="polite">
            <PulseDot />
            <View style={{ flex: 1 }}>
              <Text style={type.heading}>You are online</Text>
              <Text style={[type.caption, { color: color.ink2 }]}>{onlineHint}</Text>
            </View>
            <Button
              title="Go offline"
              variant="outline"
              size="md"
              fullWidth={false}
              loading={busy}
              onPress={() => onToggle(false)}
              testID="go-offline"
            />
          </View>
        </FadeIn>
      ) : (
        <View style={{ gap: space.sm }}>
          <Button title="Go online" icon="power" onPress={() => onToggle(true)} loading={busy} testID="go-online" style={styles.goOnline} />
          <Text style={[type.caption, { textAlign: "center" }]}>{offlineHint}</Text>
        </View>
      )}
      {locationNote ? <Banner tone="warn" title="Location" body={locationNote} /> : null}
    </View>
  );
}

/** Two or three numbers the server keeps, side by side. */
export function StatStrip({ items }: { items: { label: string; value: string }[] }) {
  return (
    <View style={styles.stats}>
      {items.map((s, i) => (
        <View key={s.label} style={[styles.stat, i > 0 && styles.statDivider]}>
          <Text style={type.amount}>{s.value}</Text>
          <Text style={type.caption}>{s.label}</Text>
        </View>
      ))}
    </View>
  );
}

interface Stop { label: string; text: string }

interface JobCardProps {
  /** Top line: "1.2 km to pickup", "Mama's Kitchen". */
  title: string;
  subtitle?: string;
  /** What it pays, as the server sent it. */
  amount: string;
  stops: [Stop, Stop];
  facts?: string[];
  action: { title: string; onPress: () => void; loading?: boolean; disabled?: boolean };
  testID?: string;
}

/** A job on offer: what it pays, where from and to, and one button to take it (a route card). */
export function JobCard({ title, subtitle, amount, stops, facts, action, testID }: JobCardProps) {
  return (
    <Rise style={styles.job}>
      <RouteCard
        header={
          <View style={styles.jobTop}>
            <View style={{ flex: 1 }}>
              <Text style={type.heading} numberOfLines={1}>{title}</Text>
              {subtitle ? <Text style={type.caption} numberOfLines={1}>{subtitle}</Text> : null}
            </View>
            <Text style={type.amountLarge} accessibilityLabel={`Pays ${amount}`}>{amount}</Text>
          </View>
        }
        from={{ label: stops[0].label, title: stops[0].text }}
        to={{ label: stops[1].label, title: stops[1].text }}
      >
        {facts && facts.length > 0 ? (
          <View style={styles.facts}>
            {facts.map((f) => <Badge key={f} label={f} />)}
          </View>
        ) : null}
        <Button testID={testID} title={action.title} onPress={action.onPress} loading={action.loading} disabled={action.disabled} />
      </RouteCard>
    </Rise>
  );
}

/** The job in hand, on ink so it cannot be missed. */
export function CurrentJob({ stage, title, detail, amount, onPress }: { stage: string; title: string; detail: string; amount?: string; onPress: () => void }) {
  return (
    <SlideUp>
    <Pressable
      style={({ pressed }) => [styles.current, pressed && { opacity: 0.92 }]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${stage}. ${title}. Open the job.`}
    >
      <View style={styles.currentTop}>
        <PulseDot tone="live" />
        <Text style={styles.currentStage}>{stage}</Text>
        {amount ? <Text style={[type.amount, { color: color.onInk }]}>{amount}</Text> : null}
      </View>
      <Text style={styles.currentTitle} numberOfLines={1}>{title}</Text>
      <View style={styles.currentBottom}>
        <Text style={styles.currentDetail} numberOfLines={1}>{detail}</Text>
        <View style={styles.currentGo}>
          <Text style={styles.currentGoText}>Open</Text>
          <Ionicons name="arrow-forward" size={16} color={color.ink} />
        </View>
      </View>
    </Pressable>
    </SlideUp>
  );
}

/** The home screen's shape while it loads. */
export function HomeSkeleton() {
  return (
    <View style={{ padding: space.xl, gap: space.lg }} accessibilityLabel="Loading" accessibilityRole="progressbar">
      <Skeleton width="55%" height={26} />
      <Skeleton width="40%" height={14} />
      <Skeleton height={size.button} rounded={radius.md} />
      <Skeleton height={72} rounded={radius.lg} />
      <Skeleton height={180} rounded={radius.lg} />
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: space.xl, paddingTop: space.lg },
  avatar: {
    width: size.touch, height: size.touch, borderRadius: size.touch / 2, backgroundColor: color.ink,
    alignItems: "center", justifyContent: "center",
  },
  avatarText: { fontSize: 16, fontWeight: "800", color: color.onInk },
  switchWrap: { paddingHorizontal: space.xl, marginTop: space.xl, gap: space.md },
  goOnline: { height: 60, borderRadius: radius.pill },
  onlineCard: {
    flexDirection: "row", alignItems: "center", gap: space.md, padding: space.lg,
    borderRadius: radius.xl, backgroundColor: color.brandSoft,
  },
  stats: {
    flexDirection: "row", marginHorizontal: space.xl, marginTop: space.lg,
    borderRadius: radius.xl, backgroundColor: color.canvas, paddingVertical: space.lg, ...shadow.card,
  },
  stat: { flex: 1, alignItems: "center", gap: 2 },
  statDivider: { borderLeftWidth: 1, borderLeftColor: color.line },
  job: { marginHorizontal: space.xl, marginBottom: space.md },
  jobTop: { flexDirection: "row", alignItems: "flex-start", gap: space.md },
  facts: { flexDirection: "row", flexWrap: "wrap", gap: space.xs },
  current: { marginHorizontal: space.xl, padding: space.xl, borderRadius: radius.xl, backgroundColor: color.ink, gap: space.sm, ...shadow.float },
  currentTop: { flexDirection: "row", alignItems: "center", gap: space.sm },
  currentStage: { flex: 1, fontSize: 13, fontWeight: "700", color: color.live },
  currentTitle: { ...type.title, color: color.onInk },
  currentBottom: { flexDirection: "row", alignItems: "center", gap: space.md },
  currentDetail: { flex: 1, fontSize: 14, color: color.onInkMuted },
  currentGo: {
    flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: color.canvas,
    paddingHorizontal: space.md, height: 36, borderRadius: radius.pill,
  },
  currentGoText: { fontSize: 14, fontWeight: "700", color: color.ink },
});
