import { useCallback, useEffect, useState } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, RefreshControl, ActivityIndicator } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/request";
import { color, radius, space, type, shadow } from "@/constants/theme";
import { BRAND } from "@/constants/brand";

interface Ride {
  id: string;
  status: string;
  fareEstimate: number | string;
  fareActual: number | string | null;
  completedAt: string | null;
}
interface Statement {
  owed: number;
  limit: number;
  paused: boolean;
  entries: { id: string; kind: string; amount: number; sourceType: string; createdAt: string }[];
}

const DAY = 24 * 60 * 60 * 1000;

function startOfToday(): number {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

const rand = (n: number) => `R${n.toFixed(2)}`;

/**
 * What an operator took and what they owe, from the server's records only.
 *
 * Passengers pay the operator directly, so "earned" is the fare of each completed ride
 * (the actual fare when the driver entered one, else the estimate). What is owed comes
 * from the fee ledger (GET /api/operators/me/statement), never from a stored balance.
 * Scooter riders have no fare here: their delivery count comes from the fee rows.
 */
export default function EarningsScreen() {
  const router = useRouter();
  const { token, user } = useAuth();
  const isDriver = user?.role === "DRIVER";
  const [rides, setRides] = useState<Ride[]>([]);
  const [statement, setStatement] = useState<Statement | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const [r, s] = await Promise.all([
      isDriver ? api<{ items: Ride[] }>(token, "/api/rides?pageSize=100") : Promise.resolve(null),
      api<Statement>(token, "/api/operators/me/statement"),
    ]);
    if (r?.ok && r.data) setRides(r.data.items);
    if (s.ok && s.data) setStatement(s.data);
    setLoading(false);
  }, [token, isDriver]);

  useEffect(() => { load(); }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const today = startOfToday();
  const done = rides.filter((r) => r.status === "COMPLETED" && r.completedAt);
  const fareOf = (r: Ride) => Number(r.fareActual ?? r.fareEstimate);
  const since = (from: number) => done.filter((r) => new Date(r.completedAt!).getTime() >= from);
  const periods = [
    { label: "Today", rides: since(today) },
    { label: "Last 7 days", rides: since(today - 6 * DAY) },
    { label: "Last 30 days", rides: since(today - 29 * DAY) },
  ];
  const week = periods[1].rides;
  const deliveriesThisWeek = (statement?.entries ?? []).filter(
    (e) => e.kind === "FEE_DUE" && e.sourceType === "DELIVERY" && new Date(e.createdAt).getTime() >= today - 6 * DAY,
  ).length;

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <ActivityIndicator style={{ flex: 1 }} color={color.ink} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: space.xxl }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={color.ink} />}
      >
        <Text style={styles.title}>Earnings</Text>

        <View style={styles.hero}>
          <Text style={styles.heroLabel}>{isDriver ? "Fares, last 7 days" : "Deliveries, last 7 days"}</Text>
          <Text style={styles.heroAmount}>
            {isDriver ? rand(week.reduce((n, r) => n + fareOf(r), 0)) : String(deliveriesThisWeek)}
          </Text>
          {isDriver && (
            <Text style={styles.heroSub}>{week.length} completed {week.length === 1 ? "ride" : "rides"}</Text>
          )}
        </View>

        {isDriver && (
          <View style={styles.list}>
            {periods.map((p, i) => (
              <View key={p.label} style={[styles.row, i > 0 && styles.rowBorder]}>
                <View>
                  <Text style={styles.rowLabel}>{p.label}</Text>
                  <Text style={styles.rowSub}>{p.rides.length} {p.rides.length === 1 ? "ride" : "rides"}</Text>
                </View>
                <Text style={styles.rowAmount}>{rand(p.rides.reduce((n, r) => n + fareOf(r), 0))}</Text>
              </View>
            ))}
          </View>
        )}

        {statement && (
          <TouchableOpacity style={styles.owedCard} activeOpacity={0.85} onPress={() => router.push("/operator" as never)}>
            <View style={{ flex: 1 }}>
              <Text style={styles.owedLabel}>Fees you owe {BRAND}</Text>
              <Text style={[styles.owedAmount, statement.paused && { color: color.danger }]}>{rand(statement.owed)}</Text>
              <Text style={styles.rowSub}>
                {statement.paused
                  ? `Over the ${rand(statement.limit)} limit: paid work is paused until a payment is recorded.`
                  : `Paid work pauses above ${rand(statement.limit)}.`}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={color.ink} />
          </TouchableOpacity>
        )}

        <Text style={styles.note}>
          Passengers and customers pay you directly, in cash or by EFT. Our fee on each job is recorded
          as owed; when you pay it, an admin records the payment.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: color.surface },
  title: { ...type.title, paddingHorizontal: space.xl, paddingTop: space.lg },
  hero: { paddingHorizontal: space.xl, paddingTop: space.xl, paddingBottom: space.lg },
  heroLabel: type.label,
  heroAmount: { fontSize: 44, lineHeight: 52, fontWeight: "800", letterSpacing: -1.2, color: color.ink, marginTop: space.xs },
  heroSub: { ...type.body, color: color.muted },
  list: {
    marginHorizontal: space.xl,
    borderRadius: radius.xl,
    backgroundColor: color.canvas,
    paddingHorizontal: space.lg,
    ...shadow.card,
  },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: space.lg },
  rowBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: color.line },
  rowLabel: { fontSize: 15, fontWeight: "600", color: color.ink },
  rowSub: { ...type.caption, marginTop: 2 },
  rowAmount: { fontSize: 17, fontWeight: "700", color: color.ink, fontVariant: ["tabular-nums"] },
  owedCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: space.md,
    marginHorizontal: space.xl,
    marginTop: space.lg,
    padding: space.lg,
    borderRadius: radius.xl,
    backgroundColor: color.canvas,
    ...shadow.card,
  },
  owedLabel: type.label,
  owedAmount: { fontSize: 24, fontWeight: "800", color: color.ink, marginTop: 2 },
  note: { ...type.caption, paddingHorizontal: space.xl, marginTop: space.lg, lineHeight: 18 },
});
