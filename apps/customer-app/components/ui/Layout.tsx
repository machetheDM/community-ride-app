import React from "react";
import { Pressable, StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { color, radius, shadow, size, space, type } from "@/constants/theme";
import { IconButton } from "./Button";
import { RollNumber } from "./Motion";

interface ScreenHeaderProps {
  title: string;
  /** Shows a 44-point back button that calls this. */
  onBack?: () => void;
  backIcon?: "arrow-back" | "close";
  right?: React.ReactNode;
}

/** The top of a screen that is not a tab: back, a centred title, one optional action. */
export function ScreenHeader({ title, onBack, backIcon = "arrow-back", right }: ScreenHeaderProps) {
  return (
    <View style={styles.header}>
      <View style={styles.headerSide}>
        {onBack ? (
          <IconButton icon={backIcon} label={backIcon === "close" ? "Close" : "Back"} onPress={onBack} variant="plain" />
        ) : null}
      </View>
      <Text style={styles.headerTitle} numberOfLines={1} accessibilityRole="header">{title}</Text>
      <View style={[styles.headerSide, styles.headerRight]}>{right}</View>
    </View>
  );
}

/** A large title at the top of a tab, with an optional line under it. */
export function PageTitle({ title, subtitle, right, titleStyle }: { title: string; subtitle?: string; right?: React.ReactNode; titleStyle?: StyleProp<TextStyle> }) {
  return (
    <View style={styles.pageTitle}>
      <View style={{ flex: 1 }}>
        <Text style={[type.display, titleStyle]} accessibilityRole="header">{title}</Text>
        {subtitle ? <Text style={[type.body, styles.pageSub]}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );
}

/** A section's heading, with an optional link on the right ("See all"). */
export function SectionHeader({
  title, action, onAction, style, titleStyle,
}: { title: string; action?: string; onAction?: () => void; style?: StyleProp<ViewStyle>; titleStyle?: StyleProp<TextStyle> }) {
  return (
    <View style={[styles.section, style]}>
      <Text style={[type.heading, styles.sectionTitle, titleStyle]} accessibilityRole="header">{title}</Text>
      {action && onAction ? (
        <Pressable onPress={onAction} hitSlop={12} accessibilityRole="link" style={styles.sectionAction}>
          <Text style={styles.sectionActionText}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

interface CardProps {
  children: React.ReactNode;
  /**
   * `surface` sits on white; `outline` is white with a line; `raised` is a white card on the grey
   * page (round 2); `ink` is the live state.
   */
  tone?: "surface" | "outline" | "raised" | "brand" | "ink";
  onPress?: () => void;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const CARD_BG = { surface: color.surface, outline: color.canvas, raised: color.canvas, brand: color.brandSoft, ink: color.ink } as const;

/** A grouped block. Pressable when it has `onPress`, with a press state. */
export function Card({ children, tone = "surface", onPress, accessibilityLabel, style, testID }: CardProps) {
  const base = [styles.card, { backgroundColor: CARD_BG[tone] }, tone === "outline" && styles.cardOutline, tone === "raised" && styles.cardRaised];
  if (!onPress) return <View testID={testID} style={[...base, style]}>{children}</View>;
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={({ pressed }) => [...base, pressed && styles.cardPressed, style]}
    >
      {children}
    </Pressable>
  );
}

interface ListRowProps {
  title: string;
  subtitle?: string;
  icon?: React.ComponentProps<typeof Ionicons>["name"];
  /** A picture in place of the icon. */
  leading?: React.ReactNode;
  /** A tinted icon tile: brand for good news, danger for a warning. */
  iconTone?: "neutral" | "brand" | "danger" | "warn";
  right?: React.ReactNode;
  /** Shows a chevron and makes the whole row one 56-point target. */
  onPress?: () => void;
  destructive?: boolean;
  last?: boolean;
  testID?: string;
}

const ICON_TONE = {
  neutral: { bg: color.surface, fg: color.ink },
  brand: { bg: color.brandSoft, fg: color.brand },
  danger: { bg: color.dangerSoft, fg: color.danger },
  warn: { bg: color.warnSoft, fg: color.warn },
} as const;

/** One line of a list: an icon, a title and a detail, something on the right. */
export function ListRow({
  title, subtitle, icon, leading, iconTone = "neutral", right, onPress, destructive, last, testID,
}: ListRowProps) {
  const tone = ICON_TONE[destructive ? "danger" : iconTone];
  const body = (
    <>
      {leading ? leading : icon ? (
        <View style={[styles.rowIcon, { backgroundColor: tone.bg }]}>
          <Ionicons name={icon} size={20} color={tone.fg} />
        </View>
      ) : null}
      <View style={styles.rowText}>
        <Text style={[type.bodyStrong, destructive && { color: color.danger }]} numberOfLines={1}>{title}</Text>
        {subtitle ? <Text style={type.caption} numberOfLines={2}>{subtitle}</Text> : null}
      </View>
      {right}
      {onPress ? <Ionicons name="chevron-forward" size={18} color={color.subtle} /> : null}
    </>
  );
  const rowStyle = [styles.row, !last && styles.rowDivider];
  if (!onPress) return <View testID={testID} style={rowStyle}>{body}</View>;
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={subtitle ? `${title}. ${subtitle}` : title}
      style={({ pressed }) => [...rowStyle, pressed && { backgroundColor: color.surface }]}
    >
      {body}
    </Pressable>
  );
}

type BadgeTone = "neutral" | "brand" | "warn" | "danger" | "info" | "ink";

const BADGE = {
  neutral: { bg: color.sunken, fg: color.ink2 },
  brand: { bg: color.brandSoft, fg: color.brand },
  warn: { bg: color.warnSoft, fg: color.warn },
  danger: { bg: color.dangerSoft, fg: color.danger },
  info: { bg: color.infoSoft, fg: color.info },
  ink: { bg: color.ink, fg: color.onInk },
} as const;

/**
 * Rows grouped in one white card on the grey page (round 2). Two views, because iOS drops the
 * shadow of a view that clips its children, and the rows' press colour must not leave the corners.
 */
export function ListGroup({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.groupLift, style]}>
      <View style={styles.groupClip}>{children}</View>
    </View>
  );
}

/** A short state label: "Open", "Pending", "Delivered". Colour is never the only signal. */
export function Badge({ label, tone = "neutral", dot }: { label: string; tone?: BadgeTone; dot?: boolean }) {
  const t = BADGE[tone];
  return (
    <View style={[styles.badge, { backgroundColor: t.bg }]}>
      {dot ? <View style={[styles.badgeDot, { backgroundColor: t.fg }]} /> : null}
      <Text style={[styles.badgeText, { color: t.fg }]}>{label}</Text>
    </View>
  );
}

/**
 * A bar fixed to the bottom of the screen for the screen's main action, above the home
 * indicator, lifted off the scrolling content by a soft shadow.
 */
export function BottomBar({ children, note }: { children: React.ReactNode; note?: string }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.bottomBar, { paddingBottom: Math.max(insets.bottom, space.lg) }]}>
      {children}
      {note ? <Text style={[type.caption, styles.bottomNote]}>{note}</Text> : null}
    </View>
  );
}

/** A thin line between groups. */
export function Divider({ inset = 0 }: { inset?: number }) {
  return <View style={[styles.divider, { marginLeft: inset }]} />;
}

/** A label on the left and a value on the right: "Delivery fee  R15.00". */
export function KeyValue({ label, value, strong, rolls }: {
  label: string;
  value: string;
  strong?: boolean;
  /** The number in `value`, when it changes while the person looks at it. */
  rolls?: number;
}) {
  const figure = strong ? type.amount : [type.body, styles.kvValue];
  return (
    <View style={styles.kv}>
      <Text style={strong ? type.bodyStrong : type.body}>{label}</Text>
      {rolls === undefined ? <Text style={figure}>{value}</Text> : <RollNumber value={rolls} style={figure}>{value}</RollNumber>}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: space.sm,
    height: 56,
    // Takes the page's own colour, white or grey (round 2): no bar, no rule.
  },
  headerSide: { width: size.touch + space.sm, alignItems: "flex-start" },
  headerRight: { alignItems: "flex-end" },
  headerTitle: { ...type.heading, flex: 1, textAlign: "center" },
  pageTitle: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: space.md,
    paddingHorizontal: space.xl,
    paddingTop: space.lg,
    paddingBottom: space.md,
  },
  pageSub: { marginTop: space.xs, color: color.muted },
  section: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: space.xl,
    marginTop: space.xxl,
    marginBottom: space.md,
  },
  // The whole row less the link: a title only as wide as it measured lost its last letter on a phone.
  sectionTitle: { flex: 1, marginRight: space.md },
  sectionAction: { minHeight: size.touch, justifyContent: "center" },
  sectionActionText: { fontSize: 14, fontWeight: "700", color: color.brand },
  card: { borderRadius: radius.lg, padding: space.lg },
  cardOutline: { borderWidth: 1, borderColor: color.line },
  cardRaised: { borderRadius: radius.xl, padding: space.xl, ...shadow.card },
  groupLift: { marginHorizontal: space.xl, borderRadius: radius.xl, backgroundColor: color.canvas, ...shadow.card },
  groupClip: { borderRadius: radius.xl, overflow: "hidden" },
  cardPressed: { opacity: 0.92, transform: [{ scale: 0.99 }] },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    minHeight: 60,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    backgroundColor: color.canvas,
  },
  rowDivider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: color.line },
  rowIcon: { width: 40, height: 40, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  rowText: { flex: 1, gap: space.xxs },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: space.xs,
    paddingHorizontal: space.sm,
    paddingVertical: 3,
    borderRadius: radius.pill,
  },
  badgeDot: { width: 6, height: 6, borderRadius: 3 },
  badgeText: { fontSize: 12, lineHeight: 16, fontWeight: "700" },
  bottomBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: space.xl,
    paddingTop: space.md,
    backgroundColor: color.canvas,
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    ...shadow.raised,
  },
  bottomNote: { textAlign: "center", marginTop: space.sm },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: color.line },
  kv: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: space.xs },
  kvValue: { fontVariant: ["tabular-nums"] },
});
