import React, { useCallback, useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { PageGround } from "@/components/brand/PageGround";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/request";
import type { ReportAbout } from "@/lib/reports";
import { color, space, type } from "@/constants/theme";
import { Alert, Button, EmptyState, ErrorState, ListGroup, ListRow, ScreenHeader, SkeletonList } from "@/components/ui";

/**
 * The people this account has blocked, and how to undo it (ADR 0021). It never says who has
 * blocked you: nobody is told that. The same file is in both apps.
 */

interface Blocked {
  id: string;
  about: ReportAbout;
  name: string;
  createdAt: string;
}

const WHO: Record<ReportAbout, string> = {
  CUSTOMER: "Customer",
  DRIVER: "Driver",
  RIDER: "Delivery rider",
  AGENT: "Errand Agent",
  PHARMACY: "Pharmacy",
  STORE: "Shop",
};

const day = (iso: string) => new Intl.DateTimeFormat("en-ZA", { timeZone: "Africa/Johannesburg", day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));

export default function BlockedScreen() {
  const router = useRouter();
  const { token } = useAuth();
  const [people, setPeople] = useState<Blocked[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [ending, setEnding] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return; // the saved sign-in is still being read
    const res = await api<Blocked[]>(token, "/api/blocks");
    if (res.ok) setPeople(res.data ?? []);
    setFailed(res.ok ? null : res.error);
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const unblock = (p: Blocked) =>
    Alert.alert(`Unblock ${p.name}?`, "You may be matched again, and can write to and call each other on a job.", [
      { text: "Keep blocked", style: "cancel" },
      {
        text: "Unblock",
        onPress: async () => {
          setEnding(p.id);
          const res = await api(token, `/api/blocks/${p.id}/end`, { method: "POST" });
          setEnding(null);
          if (!res.ok) Alert.alert("Not unblocked", res.error ?? "Try again.");
          await load();
        },
      },
    ]);

  return (
    <SafeAreaView style={styles.page} edges={["top"]}>
      <PageGround scene="homes" />
      <ScreenHeader title="Blocked people" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content}>
        {failed ? (
          <ErrorState message={failed} onRetry={() => void load()} />
        ) : !people ? (
          <SkeletonList rows={3} />
        ) : people.length === 0 ? (
          <EmptyState
            icon="people-outline"
            title="You have blocked nobody"
            body="To block someone, open the ride, order or list you had with them."
          />
        ) : (
          <>
            <Text style={styles.note}>You are not matched with the people below, and neither of you can write to or call the other. They are not told.</Text>
            <ListGroup style={{ marginHorizontal: 0 }}>
              {people.map((p, i) => (
                <ListRow
                  key={p.id}
                  title={p.name}
                  subtitle={`${WHO[p.about]}, since ${day(p.createdAt)}`}
                  right={<Button title="Unblock" size="md" variant="outline" fullWidth={false} loading={ending === p.id} onPress={() => unblock(p)} accessibilityLabel={`Unblock ${p.name}`} />}
                  last={i === people.length - 1}
                />
              ))}
            </ListGroup>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.surface },
  content: { paddingHorizontal: space.xl, paddingBottom: space.xxxl, gap: space.lg },
  note: { ...type.body, color: color.muted },
});
