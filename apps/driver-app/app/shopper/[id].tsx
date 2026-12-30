import React, { useCallback, useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { OnGround } from "@/components/brand/PageGround";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/request";
import { Awning } from "@/components/brand/Awning";
import { GreenTop } from "@/components/GreenTop";
import { JobPerson } from "@/components/JobKit";
import { PersonActions } from "@/components/PersonActions";
import { SHOPPER_SERVICE } from "@/constants/brand";
import { headline } from "@/constants/fonts";
import { count } from "@/lib/count";
import { color, radius, rands, shadow, space, type } from "@/constants/theme";
import { Alert, Banner, Button, ErrorState, KeyValue, PressScale, ScreenHeader, SkeletonList, TextField } from "@/components/ui";
import { ERRAND_STATUS, ITEM_STATUS, type Errand, type ErrandItem } from "@/lib/errands";

/**
 * Shopping a list (backlog R9, ADR 0017). Nothing can be ticked before you confirm the
 * deposit reached your own account. Tick each item with what the till charged, mark it not
 * found, or ask the customer about a substitute; photograph each store's till slip; then
 * pack, and the list goes to the riders like any delivery.
 *
 * One line is open at a time: the one being looked for on the shelf, first the first still to find.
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
  const [picked, setPicked] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const insets = useSafeAreaInsets();

  const load = useCallback(async () => {
    if (!token) return;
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

  async function price(item: ErrandItem) {
    const amount = Number((prices[item.id] ?? "").replace(",", "."));
    if (!Number.isFinite(amount) || amount <= 0) return Alert.alert("Enter a price", "About what the whole line will cost, in rands.");
    if (await step(item.id, itemPath(item), { method: "PATCH", body: { action: "PRICE", price: amount } })) setPrices((p) => ({ ...p, [item.id]: "" }));
  }

  async function ask(item: ErrandItem) {
    const question = (questions[item.id] ?? "").trim();
    if (question.length < 3) return Alert.alert("Write your question", "Such as: no 700g, take the 600g?");
    if (await step(item.id, itemPath(item), { method: "PATCH", body: { action: "ASK", question } })) {
      setQuestions((q) => ({ ...q, [item.id]: "" }));
      setAsking(null);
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
  // A line nobody has recorded a price for: priced here first, so the deposit is never R0.
  const pricing = errand.status === "ACCEPTED" && !errand.deposit.due;
  const items = errand.stores.flatMap((s) => s.items);
  const got = items.filter((i) => i.status === "FOUND").length;
  // Something to do on this line now.
  const todo = (i: ErrandItem) => (pricing ? i.estimate === null : shopping && i.status === "PENDING");
  const open = (items.find((i) => i.id === picked && todo(i)) ?? items.find(todo))?.id ?? null;
  const customer = errand.customer?.name ?? "The customer";
  const deposit = errand.deposit.due
    ? `Deposit ${errand.deposit.confirmedAt ? "received" : "not in yet"}: ${rands(errand.deposit.due)}`
    : pricing ? "The deposit comes after" : status.label;
  const balanceDue = (errand.status === "PACKED" || errand.status === "DELIVERED") && !errand.balanceConfirmedAt;

  return (
    <View style={styles.page}>
      <SafeAreaView style={styles.page} edges={["top"]}>
        <OnGround scene="shops">
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={{ paddingBottom: shopping ? 130 + insets.bottom : space.xxxl + insets.bottom }}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} tintColor={color.live} colors={[color.brand]} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
        >
          <GreenTop
            label={`${customer}’s list`}
            title={shopping ? `${got} of ${items.length} found` : status.label === "Pay the deposit" ? (pricing ? "Price the items" : "Wait for the deposit") : status.label}
            detail={deposit}
            picture="basket"
            small
            onBack={() => router.back()}
          />

          <View style={styles.notes}>
            {errand.closed ? (
              <Banner
                tone="warn"
                title={`Our team closed this: ${errand.closed.text.toLowerCase()}.`}
                body={
                  errand.closed.depositReturnDue
                    ? `Return the customer's ${rands(errand.closed.deposit ?? "0")} deposit to them. Quote ${errand.reference} to our team in Help.`
                    : `Quote ${errand.reference} to our team in Help if you have a question.`
                }
              />
            ) : null}
            {pricing ? (
              <Banner tone="info" title="Price the items first" body="We have no price for some items. Enter about what each line will cost; half the total is your deposit." />
            ) : null}
            {errand.status === "ACCEPTED" && !pricing ? (
              <>
                <Banner tone="info" title="Do not shop yet" body="Check your bank. Only once the deposit is in your account, confirm it here; then you can shop." />
                <Button title="The deposit is in my account" loading={busy === "deposit"} onPress={() => step("deposit", `/api/errands/${id}/deposit`, { method: "POST" })} />
              </>
            ) : null}
            {balanceDue ? (
              <Button title="The rest is in my account" loading={busy === "balance"} onPress={() => step("balance", `/api/errands/${id}/balance`, { method: "POST" })} />
            ) : null}
          </View>

          {errand.stores.map((store) => {
            const slips = errand.slips.filter((s) => s.storeId === store.storeId).length;
            return (
              <View key={store.storeId} style={styles.store}>
                <Awning stripes={15} height={20} drop={9} />
                <View style={styles.sign}>
                  <Text style={styles.signName} accessibilityRole="header">{store.name}</Text>
                  <Text style={type.label}>{count(store.items.length, "item")}</Text>
                </View>
                {store.items.map((item) => (
                  <Line
                    key={item.id}
                    item={item}
                    customer={customer}
                    open={open === item.id}
                    onOpen={todo(item) && open !== item.id ? () => setPicked(item.id) : undefined}
                  >
                    {pricing ? (
                      <>
                        <TextField
                          label="About what the line costs (R)"
                          value={prices[item.id] ?? ""}
                          onChangeText={(t) => setPrices((p) => ({ ...p, [item.id]: t }))}
                          keyboardType="decimal-pad"
                          hint="Your estimate, for the deposit. You enter the till price later."
                        />
                        <Button title="Save price" size="md" loading={busy === item.id} onPress={() => price(item)} />
                      </>
                    ) : (
                      <>
                        <TextField
                          label="Till price for the line (R)"
                          value={prices[item.id] ?? ""}
                          onChangeText={(t) => setPrices((p) => ({ ...p, [item.id]: t }))}
                          keyboardType="decimal-pad"
                          hint={item.estimate ? `Last recorded about ${rands(item.estimate)}` : "No price recorded yet"}
                        />
                        <Button title="Found" size="md" icon="checkmark" loading={busy === item.id} onPress={() => found(item)} />
                        <View style={styles.two}>
                          <Button title="Not here" size="md" variant="outline" fullWidth={false} style={{ flex: 1 }} onPress={() => step(item.id, itemPath(item), { method: "PATCH", body: { action: "NOT_FOUND" } })} />
                          {errand.contactClosed ? null : (
                            <Button title="Ask" size="md" variant="outline" fullWidth={false} style={{ flex: 1 }} onPress={() => setAsking(asking === item.id ? null : item.id)} />
                          )}
                        </View>
                        {errand.contactClosed ? (
                          <Text style={type.caption}>You cannot send this customer a question. Mark the item found or not here.</Text>
                        ) : asking === item.id ? (
                          <>
                            <TextField label="Ask about a substitute" value={questions[item.id] ?? ""} onChangeText={(t) => setQuestions((q) => ({ ...q, [item.id]: t }))} maxLength={300} placeholder="No 700g, take the 600g?" autoFocus />
                            <Button title={`Send to ${customer === "The customer" ? "the customer" : customer}`} size="md" variant="secondary" loading={busy === item.id} onPress={() => ask(item)} />
                          </>
                        ) : null}
                      </>
                    )}
                  </Line>
                ))}
                {shopping ? (
                  <Pressable
                    style={({ pressed }) => [styles.line, pressed && { backgroundColor: color.surface }]}
                    onPress={() => photographSlip(store.storeId)}
                    disabled={busy !== null}
                    accessibilityRole="button"
                    accessibilityState={{ busy: busy === `slip-${store.storeId}` }}
                  >
                    <View style={styles.camera}><Ionicons name={slips > 0 ? "checkmark-done" : "camera-outline"} size={24} color={color.brandStrong} /></View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.lineName}>{busy === `slip-${store.storeId}` ? "Sending the photo…" : slips > 0 ? `Till slip added (${slips})` : "Photograph the till slip"}</Text>
                      <Text style={styles.lineSub}>{slips > 0 ? "Press to add another" : "When you have paid at this store"}</Text>
                    </View>
                  </Pressable>
                ) : null}
              </View>
            );
          })}

          <View style={styles.card}>
            <KeyValue label="Deposit the customer pays you" value={errand.deposit.due ? rands(errand.deposit.due) : "Price the items first"} />
            <KeyValue label="Your shopping fee" value={rands(errand.fees.shopperFee)} />
            {!shopping ? <KeyValue label="Bought" value={rands(errand.goods.paidSoFar)} /> : null}
            <KeyValue label="The rest, still to be paid" value={rands(errand.balanceDue)} strong />
          </View>
          {errand.acceptedAt ? (
            <View style={styles.notes}>
              {errand.customer && ["ACCEPTED", "DEPOSIT_CONFIRMED", "PACKED"].includes(errand.status) ? (
                <JobPerson face={{ job: "ERRAND", id: errand.id, about: "CUSTOMER" }} name={errand.customer.name} detail="You shop for them" />
              ) : null}
              <PersonActions job="errand" id={errand.id} person="CUSTOMER" about="CUSTOMER" name={errand.customer?.name ?? "the customer"} onBlocked={load} />
            </View>
          ) : null}
        </ScrollView>
        </OnGround>
      </SafeAreaView>

      {shopping ? (
        <View style={[styles.till, { bottom: Math.max(insets.bottom, space.lg) }]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.tillLabel} maxFontSizeMultiplier={1.2}>Bought so far, limit {rands(errand.goods.limit)}</Text>
            <Text style={styles.tillAmount} maxFontSizeMultiplier={1.2}>{rands(errand.goods.paidSoFar)}</Text>
          </View>
          <PressScale
            style={[styles.tillButton, busy !== null && { opacity: 0.6 }]}
            onPress={() => step("pack", `/api/errands/${id}/pack`, { method: "POST" })}
            disabled={busy !== null}
            accessibilityRole="button"
            accessibilityLabel="Packed: call a rider"
            accessibilityState={{ busy: busy === "pack" }}
          >
            <Text style={styles.tillButtonText} maxFontSizeMultiplier={1.2}>{busy === "pack" ? "Calling…" : "Call a rider"}</Text>
          </PressScale>
        </View>
      ) : null}
    </View>
  );
}

/** One line of the list: a circle that fills when it is found, and its own controls while it is the open one. */
function Line({ item, customer, open, onOpen, children }: { item: ErrandItem; customer: string; open: boolean; onOpen?: () => void; children: React.ReactNode }) {
  const got = item.status === "FOUND";
  const none = item.status === "NOT_FOUND";
  const sub = item.status === "ASKED" ? `${customer} is choosing: ${item.question}`
    : item.answer ? `${customer} says: ${item.answer}`
    : item.status === "PENDING" ? (item.estimate ? `About ${rands(item.estimate)} last time` : ITEM_STATUS.PENDING)
    : ITEM_STATUS[item.status];
  return (
    <Pressable
      style={[styles.line, open && styles.lineOpen]}
      onPress={onOpen}
      disabled={!onOpen}
      accessibilityRole={onOpen ? "button" : undefined}
      // The open line holds its own controls, so it is not one single element for a screen reader.
      accessible={!open}
    >
      <View style={styles.lineHead}>
        <View style={[styles.tick, got && styles.tickGot]}>
          {got ? <Ionicons name="checkmark" size={20} color={color.onInk} /> : none ? <Ionicons name="close" size={20} color={color.muted} /> : null}
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.lineName, (got || none) && { color: color.muted }]}>{item.quantity} × {item.name}</Text>
          <Text style={[styles.lineSub, item.status === "ASKED" && styles.lineAsked]}>{sub}</Text>
        </View>
        {got ? <Text style={styles.linePrice}>{rands(item.pricePaid ?? "0")}</Text> : null}
      </View>
      {open ? <View style={styles.controls}>{children}</View> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.deep },
  scroll: { flex: 1 },
  content: { padding: space.lg },
  notes: { paddingHorizontal: space.xl, gap: space.md, marginTop: space.md },
  card: { marginHorizontal: space.xl, marginTop: space.md, padding: space.xl, borderRadius: 26, backgroundColor: color.canvas, ...shadow.card },

  // White on the grey page without a shadow: iOS drops the shadow of a view that clips, and the awning needs the clip.
  store: { marginHorizontal: space.xl, marginTop: space.md, borderRadius: 26, overflow: "hidden", backgroundColor: color.canvas },
  sign: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: space.md, paddingHorizontal: 18, paddingTop: space.sm, paddingBottom: space.sm },
  signName: { ...headline, flex: 1, fontSize: 21, lineHeight: 27, letterSpacing: -0.6, color: color.ink },
  line: { borderTopWidth: 1, borderTopColor: color.line, paddingHorizontal: 18, paddingVertical: 11, minHeight: 60, flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: space.md },
  lineOpen: { backgroundColor: color.brandSoft },
  lineHead: { flexDirection: "row", alignItems: "center", gap: space.md, width: "100%" },
  lineName: { fontSize: 16, lineHeight: 21, fontWeight: "700", color: color.ink },
  lineSub: { fontSize: 13, lineHeight: 18, color: color.muted },
  lineAsked: { color: color.warn, fontWeight: "600" },
  linePrice: { fontSize: 16, lineHeight: 21, fontWeight: "800", color: color.ink, fontVariant: ["tabular-nums"] },
  tick: { width: 32, height: 32, borderRadius: 16, borderWidth: 2.5, borderColor: color.subtle, alignItems: "center", justifyContent: "center" },
  tickGot: { backgroundColor: color.brand, borderColor: color.brand },
  camera: { width: 32, alignItems: "center" },
  controls: { width: "100%", gap: space.sm, paddingBottom: space.xs },
  two: { flexDirection: "row", gap: space.sm },

  till: {
    position: "absolute", left: space.lg, right: space.lg, minHeight: 70, borderRadius: radius.pill, backgroundColor: color.deep,
    flexDirection: "row", alignItems: "center", gap: space.md, paddingLeft: 22, paddingRight: 10, paddingVertical: 10, ...shadow.float,
  },
  tillLabel: { fontSize: 12.5, lineHeight: 17, color: color.brandSoft },
  tillAmount: { ...headline, fontSize: 19, lineHeight: 24, letterSpacing: -0.5, color: color.canvas },
  tillButton: { height: 50, borderRadius: radius.pill, backgroundColor: color.canvas, paddingHorizontal: space.xl, alignItems: "center", justifyContent: "center" },
  tillButtonText: { fontSize: 15.5, fontWeight: "700", color: color.ink },
});
