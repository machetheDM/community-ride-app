import React, { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useAuth } from "@/context/AuthContext";
import { api, sastDateTime } from "@/lib/request";
import { PHARMACY_SERVICE, SHOPPER_SERVICE } from "@/constants/brand";
import { color, space } from "@/constants/theme";
import { Badge, EmptyState, ErrorState, ListGroup, ListRow, ScreenHeader, SkeletonList } from "@/components/ui";
import { ERRAND_STATUS, type Errand } from "@/lib/errands";

/** The customer's shopper lists and pharmacy orders, newest first (R9, R10). */
export default function ErrandsScreen() {
  const router = useRouter();
  const { token } = useAuth();
  const [errands, setErrands] = useState<Errand[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const res = await api<Errand[]>(token, "/api/errands");
    if (!res.ok) return setFailed(res.error);
    setFailed(null);
    setErrands(res.data ?? []);
  }, [token]);
  useEffect(() => {
    load();
  }, [load]);

  return (
    <SafeAreaView style={styles.page} edges={["top"]}>
      <ScreenHeader title="Your errands" onBack={() => router.back()} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
      >
        {failed ? (
          <ErrorState message={failed} onRetry={load} />
        ) : errands === null ? (
          <SkeletonList rows={3} />
        ) : errands.length === 0 ? (
          <EmptyState icon="basket-outline" title="No errands yet" body="Send a shopping list or a pharmacy order from the Stores tab." />
        ) : (
          <ListGroup>
            {errands.map((e, i) => {
              const s = ERRAND_STATUS[e.status];
              return (
                <ListRow
                  key={e.id}
                  last={i === errands.length - 1}
                  icon={e.kind === "PHARMACY" ? "medkit-outline" : "basket-outline"}
                  title={e.kind === "PHARMACY" ? PHARMACY_SERVICE : SHOPPER_SERVICE}
                  subtitle={sastDateTime(e.createdAt)}
                  right={<Badge label={s.label} tone={s.tone} />}
                  onPress={() => router.push({ pathname: "/errand/[id]", params: { id: e.id } })}
                />
              );
            })}
          </ListGroup>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.surface },
  content: { padding: space.lg, gap: space.lg },
});
