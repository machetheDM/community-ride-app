import React, { useCallback, useEffect, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/request";
import { SHOPPER_SERVICE } from "@/constants/brand";
import { color, rands, space, type } from "@/constants/theme";
import { Alert, Badge, Banner, Button, Card, ErrorState, KeyValue, ScreenHeader, SectionHeader, SkeletonList, TextField } from "@/components/ui";
import { ERRAND_STATUS, ITEM_STATUS, type Errand, type ErrandItem } from "@/lib/errands";

/**
 * Shopping a list (backlog R9, ADR 0017). Nothing can be ticked before you confirm the
 * deposit reached your own account. Tick each item with what the till charged, mark it not
 * found, or ask the customer about a substitute; photograph each store's till slip; then
 * pack, and the list goes to the riders like any delivery.
 */
export default function ShopList() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { token } = useAuth();
  const [errand, setErrand] = useState<Errand | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [questions, setQuestions] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const res = await api<Errand>(token, `/api/errands/${id}`);
    if (!res.ok || !res.data) return setFailed(res.error);
    setFailed(null);
    setErrand(res.data);
  }, [token, id]);

  useEffect(() => {
    load();
    // Answers to questions arrive from the customer while you shop.
    const t = setInterval(load, 10_000);
    return () => clearInterval(t);
  }, [load]);

  async function step(key: string, path: string, init: { method: string; body?: unknown }) {
    setBusy(key);
    const res = await api<Errand>(token, path, init);
    setBusy(null);
    if (!res.ok || !res.data) {
      Alert.alert("Not done", res.error ?? "");
      return false;
    }
    setErrand(res.data);
    return true;
  }

  const itemPath = (item: ErrandItem) => `/api/errands/${id}/items/${item.id}`;

  async function found(item: ErrandItem) {
    const price = Number((prices[item.id] ?? "").replace(",", "."));
    if (!Number.isFinite(price) || price < 0) return Alert.alert("Enter the till price", "What the till charged for this line, in rands.");
    await step(item.id, itemPath(item), { method: "PATCH", body: { action: "FOUND", pricePaid: price } });
  }

  async function ask(item: ErrandItem) {
    const question = (questions[item.id] ?? "").trim();
    if (question.length < 3) return Alert.alert("Write your question", "Such as: no 700g, take the 600g?");
    if (await step(item.id, itemPath(item), { method: "PATCH", body: { action: "ASK", question } })) {
      setQuestions((q) => ({ ...q, [item.id]: "" }));
    }
  }

  async function photographSlip(storeId: string) {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) return Alert.alert("Camera needed", "Allow the camera to photograph the till slip.");
    const shot = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.5, base64: true, exif: false });
    if (shot.canceled || !shot.assets[0]?.base64) return;
    await step(`slip-${storeId}`, `/api/errands/${id}/slips`, { method: "POST", body: { storeId, image: shot.assets[0].base64 } });
  }

  if (failed) return <SafeAreaView style={styles.page}><ScreenHeader title={SHOPPER_SERVICE} onBack={() => router.back()} /><ErrorState message={failed} onRetry={load} /></SafeAreaView>;
  if (!errand) return <SafeAreaView style={styles.page}><ScreenHeader title={SHOPPER_SERVICE} onBack={() => router.back()} /><View style={styles.content}><SkeletonList rows={4} /></View></SafeAreaView>;

  const status = ERRAND_STATUS[errand.status];
  const shopping = errand.status === "DEPOSIT_CONFIRMED";

  return (
    <SafeAreaView style={styles.page} edges={["top"]}>
      <ScreenHeader title={SHOPPER_SERVICE} onBack={() => router.back()} right={<Badge label={status.label} tone={status.tone} dot />} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
        keyboardShouldPersistTaps="handled"
      >
        <Card>
          <KeyValue label="Deposit the customer pays you" value={rands(errand.deposit.due ?? "0")} />
          <KeyValue label="Bought so far" value={rands(errand.goods.paidSoFar)} />
          <KeyValue label="Limit" value={rands(errand.goods.limit)} />
          <KeyValue label="Your shopping fee" value={rands(errand.fees.shopperFee)} />
          <KeyValue label="Still to collect at the door" value={rands(errand.balanceDue)} strong />
        </Card>

        {errand.status === "ACCEPTED" ? (
          <>
            <Banner tone="info" title="Wait for the deposit" body="Check your bank. Only once it is in your account, confirm it here; then you can shop." />
            <Button title="The deposit is in my account" loading={busy === "deposit"} onPress={() => step("deposit", `/api/errands/${id}/deposit`, { method: "POST" })} />
          </>
        ) : null}

        {errand.stores.map((store) => {
          const slips = errand.slips.filter((s) => s.storeId === store.storeId).length;
          return (
            <View key={store.storeId} style={{ gap: space.sm }}>
              <SectionHeader title={store.name} />
              {store.items.map((item) => (
                <Card key={item.id} tone={item.status === "PENDING" ? "raised" : "surface"}>
                  <View style={styles.itemHead}>
                    <Text style={[type.bodyStrong, { flex: 1 }]}>{item.quantity} × {item.name}</Text>
                    <Text style={type.caption}>{item.status === "FOUND" ? rands(item.pricePaid ?? "0") : ITEM_STATUS[item.status]}</Text>
                  </View>
                  {item.answer ? <Text style={type.body}>Customer: {item.answer}</Text> : null}
                  {item.status === "ASKED" ? <Text style={[type.caption, styles.muted]}>Waiting for the customer: {item.question}</Text> : null}
                  {shopping && item.status === "PENDING" ? (
                    <>
                      <TextField
                        label="Till price for the line (R)"
                        value={prices[item.id] ?? ""}
                        onChangeText={(t) => setPrices((p) => ({ ...p, [item.id]: t }))}
                        keyboardType="decimal-pad"
                        hint={item.estimate ? `Last recorded about ${rands(item.estimate)}` : "No price recorded yet"}
                      />
                      <Button title="Found" size="md" icon="checkmark" loading={busy === item.id} onPress={() => found(item)} />
                      <Button title="Not found" size="md" variant="outline" onPress={() => step(item.id, itemPath(item), { method: "PATCH", body: { action: "NOT_FOUND" } })} />
                      <TextField label="Ask about a substitute" value={questions[item.id] ?? ""} onChangeText={(t) => setQuestions((q) => ({ ...q, [item.id]: t }))} maxLength={300} />
                      <Button title="Ask the customer" size="md" variant="ghost" onPress={() => ask(item)} />
                    </>
                  ) : null}
                </Card>
              ))}
              {shopping ? (
                <Button
                  title={slips > 0 ? `Till slip added (${slips}). Add another` : "Photograph the till slip"}
                  variant="secondary"
                  size="md"
                  icon="camera"
                  loading={busy === `slip-${store.storeId}`}
                  onPress={() => photographSlip(store.storeId)}
                />
              ) : null}
            </View>
          );
        })}

        {shopping ? (
          <Button title="Packed: call a rider" loading={busy === "pack"} onPress={() => step("pack", `/api/errands/${id}/pack`, { method: "POST" })} fullWidth />
        ) : null}
        {errand.status === "PACKED" || errand.status === "DELIVERED" ? (
          <Button title="The rest is in my account" variant="secondary" loading={busy === "balance"} onPress={() => step("balance", `/api/errands/${id}/balance`, { method: "POST" })} />
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.surface },
  content: { padding: space.lg, gap: space.lg, paddingBottom: space.xxxl },
  itemHead: { flexDirection: "row", alignItems: "center", gap: space.sm },
  muted: { color: color.muted },
});
