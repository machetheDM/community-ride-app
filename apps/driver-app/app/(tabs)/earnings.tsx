import { useCallback, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { OnGround } from "@/components/brand/PageGround";
import { GreenTop } from "@/components/GreenTop";
import { OwedMeter, type Owed } from "@/components/OwedMeter";
import { RowPicture } from "@/components/Picture";
import { useTabBarSpace } from "@/components/TabBar";
import { ErrorState, KeyValue, ListGroup, ListRow, Rise, Skeleton } from "@/components/ui";
import { color, radius, rands, shadow, space } from "@/constants/theme";
import { useAuth } from "@/context/AuthContext";
import { useEarnings, type Earnings } from "@/hooks/useEarnings";
import { count } from "@/lib/count";
import { api } from "@/lib/request";

const BAR = 104;

/**
 * What an operator took and what they owe, from the server's records only.
 *
 * Passengers and customers pay the operator directly, so "earned" is the fares and delivery fees
 * of finished jobs (GET /api/operators/me/earnings). What is owed comes from the fee ledger
 * (GET /api/operators/me/statement), never from a stored balance, and is not taken off the figure.
 */
export default function EarningsScreen() {
  const router = useRouter();
  const { token, user } = useAuth();
  const isRider = user?.role === "RIDER";
  const { earnings, reload } = useEarnings(token);
  const [statement, setStatement] = useState<Owed | null>(null);
  const [asked, setAsked] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const tabBar = useTabBarSpace();

  const load = useCallback(async () => {
    if (!token) return;
    const [, s] = await Promise.all([reload(), api<Owed>(token, "/api/operators/me/statement")]);
    if (s.ok && s.data) setStatement(s.data);
    setAsked(true);
  }, [token, reload]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const jobs = (n: number) => (isRider ? count(n, "delivery", "deliveries") : count(n, "job"));

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <OnGround scene="road">
      <ScrollView
        style={styles.scroll}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: tabBar }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={color.live} colors={[color.brand]} />}
      >
        <GreenTop
          label={isRider ? "Your delivery fees, last 7 days" : "Your fares, last 7 days"}
          title={earnings ? rands(earnings.week.amount) : "…"}
          detail={earnings ? `${jobs(earnings.week.jobs)}, paid to you directly` : undefined}
        >
          <View style={{ minHeight: BAR + 66 }}>{earnings ? <WeekBars days={earnings.days} /> : null}</View>
        </GreenTop>

        {earnings ? (
          <Rise index={1} style={styles.card}>
            <KeyValue label={`Today, ${jobs(earnings.today.jobs)}`} value={rands(earnings.today.amount)} strong />
            <KeyValue label={`Last 30 days, ${jobs(earnings.month.jobs)}`} value={rands(earnings.month.amount)} />
          </Rise>
        ) : asked ? <ErrorState message="We could not read your earnings." onRetry={load} /> : <View style={styles.wait}><Skeleton height={92} rounded={radius.xl} /></View>}

        {statement ? <OwedMeter {...statement} style={styles.owed} /> : null}

        <Rise index={3}>
          <ListGroup style={{ marginTop: space.md }}>
            <ListRow
              leading={<RowPicture name="cash" />}
              title={isRider ? "Your fees and payments" : "Documents and fees"}
              subtitle="Pay by EFT or cash. We record it, and this line goes back."
              onPress={() => router.push("/operator" as never)}
              last
            />
          </ListGroup>
        </Rise>
      </ScrollView>
      </OnGround>
    </SafeAreaView>
  );
}

/** Seven days, each bar as tall as its share of the best day; today in live green, every amount written. */
function WeekBars({ days }: { days: Earnings["days"] }) {
  const best = Math.max(...days.map((d) => d.amount), 1);
  return (
    <View style={styles.bars}>
      {days.map((d, i) => {
        const today = i === days.length - 1;
        // The date is already the South African one; noon keeps it that day in any zone.
        const at = new Date(`${d.date}T12:00:00Z`);
        const day = at.toLocaleDateString("en-ZA", { weekday: "short", timeZone: "UTC" });
        return (
          <View key={d.date} style={styles.day} accessible accessibilityLabel={`${today ? "Today" : at.toLocaleDateString("en-ZA", { weekday: "long", timeZone: "UTC" })}: ${rands(d.amount)}, ${count(d.jobs, "job")}`}>
            <Text style={styles.dayValue} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.1}>{d.amount > 0 ? `R${Math.round(d.amount)}` : "–"}</Text>
            <View style={[styles.bar, { height: Math.max(4, Math.round((d.amount / best) * BAR)) }, today && styles.barToday]} />
            <Text style={styles.dayName} numberOfLines={1} maxFontSizeMultiplier={1.1}>{today ? "Today" : day}</Text>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: color.deep },
  scroll: { flex: 1 },
  wait: { paddingHorizontal: space.xl },
  card: { marginHorizontal: space.xl, marginTop: space.md, padding: space.xl, borderRadius: 28, backgroundColor: color.canvas, ...shadow.card },

  owed: { marginHorizontal: space.xl, marginTop: space.md },

  bars: { flexDirection: "row", alignItems: "flex-end", gap: 9, paddingHorizontal: space.xl + 4, marginTop: space.xl },
  day: { flex: 1, alignItems: "stretch" },
  dayValue: { fontSize: 12.5, lineHeight: 17, fontWeight: "700", color: color.canvas, textAlign: "center", fontVariant: ["tabular-nums"] },
  dayName: { fontSize: 13, lineHeight: 17, fontWeight: "600", color: color.canvas, textAlign: "center" },
  bar: { marginTop: 5, marginBottom: 7, borderRadius: 8, borderBottomLeftRadius: 4, borderBottomRightRadius: 4, backgroundColor: color.brandSoft, opacity: 0.45 },
  barToday: { backgroundColor: color.live, opacity: 1 },
});
