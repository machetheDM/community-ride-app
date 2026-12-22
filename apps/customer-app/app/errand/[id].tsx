import React, { useCallback, useEffect, useState } from "react";
import { Image, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { useAuth } from "@/context/AuthContext";
import { api, sastDateTime } from "@/lib/request";
import { authFetch } from "@/lib/session";
import { API_URL } from "@/constants/api";
import { PHARMACY_SERVICE, SHOPPER_SERVICE } from "@/constants/brand";
import { color, radius, rands, space, type } from "@/constants/theme";
import {
  Alert, Badge, Banner, Button, Card, ErrorState, KeyValue, ListGroup, ListRow, ScreenHeader, SectionHeader, SkeletonList, TextField,
} from "@/components/ui";
import { ERRAND_STATUS, ITEM_STATUS, type Errand, type ErrandItem } from "@/lib/errands";

/**
 * One errand, live (backlog R9 and R10, ADR 0017): the shopper's ticks and prices as they
 * shop, questions about substitutes, each till slip, the payee's account for the deposit,
 * and the handover code for the door. A pharmacy order shows its conversation with the
 * pharmacist instead of a list. Refreshes every 10 seconds while open.
 */

interface Chat {
  statusLine: string;
  messages: { id: string; author: "CUSTOMER" | "PHARMACY"; body: string; createdAt: string }[];
}

/** A till slip, fetched with the customer's session and shown from memory; never a public address. */
function Slip({ errandId, slipId }: { errandId: string; slipId: string }) {
  const [uri, setUri] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    (async () => {
      const res = await authFetch(`${API_URL}/api/errands/${errandId}/slips/${slipId}`);
      if (!res.ok) return;
      const blob = await res.blob();
      const reader = new FileReader();
      reader.onload = () => live && setUri(String(reader.result));
      reader.readAsDataURL(blob);
    })().catch(() => undefined);
    return () => {
      live = false;
    };
  }, [errandId, slipId]);
  return uri ? (
    <Image source={{ uri }} style={styles.slip} resizeMode="contain" accessibilityLabel="Till slip" />
  ) : (
    <View style={[styles.slip, styles.slipWait]} />
  );
}

export default function ErrandScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { token } = useAuth();
  const [errand, setErrand] = useState<Errand | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [chat, setChat] = useState<Chat | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const res = await api<Errand>(token, `/api/errands/${id}`);
    if (!res.ok || !res.data) return setFailed(res.error);
    setErrand(res.data);
    setFailed(null);
    if (res.data.kind === "PHARMACY") {
      const c = await api<Chat>(token, `/api/errands/${id}/messages`);
      if (c.ok) setChat(c.data);
    }
  }, [token, id]);

  useEffect(() => {
    load();
    const t = setInterval(load, 10_000);
    return () => clearInterval(t);
  }, [load]);

  async function answer(item: ErrandItem) {
    const text = (answers[item.id] ?? "").trim();
    if (!text) return;
    const res = await api<Errand>(token, `/api/errands/${id}/items/${item.id}`, { method: "PATCH", body: { action: "ANSWER", answer: text } });
    if (!res.ok) return Alert.alert("Not sent", res.error ?? "");
    setErrand(res.data);
  }

  async function send() {
    const res = await api(token, `/api/errands/${id}/messages`, { method: "POST", body: { message } });
    if (!res.ok) return Alert.alert("Not sent", res.error ?? "");
    setMessage("");
    load();
  }

  /** The prescription, photographed for the pharmacist only: encrypted at rest, never a public address (ER-7). */
  async function sendScript() {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) return Alert.alert("Camera needed", "Allow the camera to photograph your prescription.");
    const shot = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 0.5, base64: true, exif: false });
    if (shot.canceled || !shot.assets[0]?.base64) return;
    const res = await api<Errand>(token, `/api/errands/${id}/script`, { method: "POST", body: { image: shot.assets[0].base64 } });
    if (!res.ok) return Alert.alert("Not sent", res.error ?? "");
    setErrand(res.data);
  }

  function cancel() {
    Alert.alert("Cancel this errand?", "You can cancel until the deposit is confirmed. If you have already paid it, ask for it back from the person you paid.", [
      { text: "Keep it", style: "cancel" },
      {
        text: "Cancel errand",
        style: "destructive",
        onPress: async () => {
          const res = await api<Errand>(token, `/api/errands/${id}/cancel`, { method: "POST" });
          if (!res.ok) return Alert.alert("Not cancelled", res.error ?? "");
          setErrand(res.data);
        },
      },
    ]);
  }

  const title = errand?.kind === "PHARMACY" ? PHARMACY_SERVICE : SHOPPER_SERVICE;
  if (failed) return <SafeAreaView style={styles.page}><ScreenHeader title={title} onBack={() => router.back()} /><ErrorState message={failed} onRetry={load} /></SafeAreaView>;
  if (!errand) return <SafeAreaView style={styles.page}><ScreenHeader title={title} onBack={() => router.back()} /><View style={styles.content}><SkeletonList rows={4} /></View></SafeAreaView>;

  const status = ERRAND_STATUS[errand.status];
  const open = !["DELIVERED", "CANCELLED", "DECLINED"].includes(errand.status);

  return (
    <SafeAreaView style={styles.page} edges={["top"]}>
      <ScreenHeader title={title} onBack={() => router.back()} right={<Badge label={status.label} tone={status.tone} dot />} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
        keyboardShouldPersistTaps="handled"
      >
        {errand.statusLine ? <Banner tone="info" title={errand.statusLine} /> : null}
        {errand.callWaiting ? (
          <Banner tone="warn" title="The pharmacist will phone you" body="They want to speak to you before approving your order. Keep your phone near." />
        ) : null}
        {errand.closed ? (
          <Banner
            tone="warn"
            title={`Our team closed this: ${errand.closed.text.toLowerCase()}.`}
            body={
              errand.closed.depositReturnDue
                ? `Your ${rands(errand.closed.deposit ?? "0")} deposit is to be returned by the person you paid. We never held it, so we cannot tell you when it is back: check your bank. Quote ${errand.reference} to our team in Help.`
                : `Quote ${errand.reference} to our team in Help if you have a question.`
            }
          />
        ) : null}
        {errand.kind === "SHOPPER" && errand.status === "ACCEPTED" && !errand.deposit.due ? (
          <Banner tone="info" title="Your Errand Agent is pricing some items" body="We had no price for them. You pay the deposit once they are priced." />
        ) : null}
        {errand.delivery?.status === "FAILED" && errand.status === "PACKED" ? (
          <Banner tone="warn" title="The rider could not deliver" body={`Our team will settle it with you. Your reference is ${errand.reference}.`} />
        ) : null}
        {errand.kind === "SHOPPER" && errand.status === "REQUESTED" ? <Banner tone="info" title="Waiting for a shopper to take your list." /> : null}

        {errand.delivery?.handoverCode ? (
          <Card tone="raised">
            <Text style={type.caps}>Your handover code</Text>
            <Text style={type.amountLarge}>{errand.delivery.handoverCode}</Text>
            <Text style={type.caption}>Give it to {errand.delivery.rider?.name ?? "the rider"} at the door, once you have the bags.</Text>
          </Card>
        ) : null}

        {errand.payee ? (
          <Card>
            <Text style={type.heading}>
              {errand.status === "DELIVERED" ? "Pay the rest" : errand.deposit.confirmedAt ? "Pay the rest at your door" : `Pay the ${errand.deposit.percent}% deposit`}
            </Text>
            <Text style={[type.caption, styles.muted]}>
              Straight to {errand.payee.name}&apos;s own account by instant EFT, never to us. Use the reference so they can see it is yours.
            </Text>
            <KeyValue label="Bank" value={errand.payee.bank} />
            <KeyValue label="Account holder" value={errand.payee.accountHolder} />
            <KeyValue label="Account number" value={errand.payee.accountNumber} />
            <KeyValue label="Branch code" value={errand.payee.branchCode} />
            <KeyValue label="Reference" value={errand.payee.reference} />
            {errand.deposit.confirmedAt ? (
              <KeyValue label="Still to pay them" value={rands(errand.balanceDue)} strong />
            ) : (
              <KeyValue label="Deposit" value={rands(errand.deposit.due ?? "0")} strong />
            )}
          </Card>
        ) : null}

        {errand.kind === "PHARMACY" ? (
          <>
            <SectionHeader title="Your order" />
            <Card>
              <Text style={type.body}>{errand.request}</Text>
              {errand.goods.estimate ? <KeyValue label="Medicine, at the pharmacy's price" value={rands(errand.goods.estimate)} /> : null}
              <KeyValue label="Service fee" value={rands(errand.fees.serviceFee)} />
              <KeyValue label="Delivery, paid to the rider" value={rands(errand.fees.deliveryFee)} />
            </Card>
            {errand.needsPrescription ? (
              errand.scriptSent ? (
                <Banner tone="brand" title={errand.scriptCheckedAt ? "The pharmacist has checked your prescription." : "Prescription sent. The pharmacist will check it."} />
              ) : errand.status === "REQUESTED" ? (
                <Card tone="outline">
                  <Text style={type.bodyStrong}>Send your prescription</Text>
                  <Text style={type.caption}>A photo of the script, for the pharmacist only. They check it before pricing your order.</Text>
                  <Button title="Photograph the prescription" size="md" icon="camera" onPress={sendScript} />
                </Card>
              ) : null
            ) : null}
            <SectionHeader title="Ask the pharmacist" />
            <Card>
              {(chat?.messages ?? []).map((m) => (
                <View key={m.id} style={[styles.bubble, m.author === "PHARMACY" ? styles.bubbleThem : styles.bubbleYou]}>
                  <Text style={type.caps}>{m.author === "PHARMACY" ? "Pharmacist" : "You"} · {sastDateTime(m.createdAt)}</Text>
                  <Text style={type.body}>{m.body}</Text>
                </View>
              ))}
              {open ? (
                <>
                  <TextField label="Your question" value={message} onChangeText={setMessage} multiline maxLength={1000} hint="Only the pharmacist reads and answers it." />
                  <Button title="Send to the pharmacist" variant="secondary" size="md" onPress={send} disabled={!message.trim()} />
                </>
              ) : null}
            </Card>
          </>
        ) : (
          <>
            <Card>
              <KeyValue label="Bought so far" value={rands(errand.goods.paidSoFar)} />
              <KeyValue label="Estimate when sent" value={rands(errand.goods.estimate ?? "0")} />
              <KeyValue label="Shopping fee" value={rands(errand.fees.shopperFee)} />
              <KeyValue label="Delivery, paid to the rider" value={rands(errand.fees.deliveryFee)} />
              {errand.goods.estimateNotice ? <Text style={[type.caption, styles.muted]}>{errand.goods.estimateNotice}</Text> : null}
            </Card>
            {errand.stores.map((store) => (
              <View key={store.storeId} style={{ gap: space.sm }}>
                <SectionHeader title={store.name} />
                <ListGroup>
                  {store.items.map((item, i) => (
                    <ListRow
                      key={item.id}
                      last={i === store.items.length - 1}
                      icon={item.status === "FOUND" ? "checkmark-circle" : item.status === "NOT_FOUND" ? "close-circle" : item.status === "ASKED" ? "help-circle" : "ellipse-outline"}
                      iconTone={item.status === "FOUND" ? "brand" : item.status === "ASKED" ? "warn" : "neutral"}
                      title={`${item.quantity} × ${item.name}`}
                      subtitle={item.status === "FOUND" ? `${ITEM_STATUS.FOUND} · ${rands(item.pricePaid ?? "0")}` : item.estimateLabel ?? (item.estimate ? `About ${rands(item.estimate)}` : ITEM_STATUS[item.status])}
                    />
                  ))}
                </ListGroup>
                {store.items
                  .filter((item) => item.status === "ASKED")
                  .map((item) => (
                    <Card key={item.id} tone="outline">
                      <Text style={type.bodyStrong}>The shopper asks about {item.name}</Text>
                      <Text style={type.body}>{item.question}</Text>
                      <TextField label="Your answer" value={answers[item.id] ?? ""} onChangeText={(t) => setAnswers((a) => ({ ...a, [item.id]: t }))} maxLength={300} />
                      <Button title="Send answer" size="md" variant="secondary" onPress={() => answer(item)} />
                    </Card>
                  ))}
                {errand.slips
                  .filter((s) => s.storeId === store.storeId)
                  .map((s) => (
                    <Slip key={s.id} errandId={errand.id} slipId={s.id} />
                  ))}
              </View>
            ))}
          </>
        )}

        {errand.declineReason ? <Banner tone="danger" title="The pharmacy could not take this order." /> : null}
        {open && (errand.status === "REQUESTED" || errand.status === "ACCEPTED") ? (
          <Button title="Cancel errand" variant="ghost" onPress={cancel} />
        ) : null}
        {errand.status === "DEPOSIT_CONFIRMED" || errand.status === "PACKED" ? (
          <>
            <Text style={[type.caption, styles.muted]}>
              Something wrong, or no answer? Our team can close this errand. Quote {errand.reference}.
            </Text>
            <Button title="Ask our team" variant="ghost" icon="chatbubble-ellipses-outline" onPress={() => router.push("/help" as never)} />
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.surface },
  content: { padding: space.lg, gap: space.lg, paddingBottom: space.xxxl },
  muted: { color: color.muted },
  slip: { width: "100%", height: 280, borderRadius: radius.md, backgroundColor: color.sunken },
  slipWait: { opacity: 0.6 },
  bubble: { padding: space.md, borderRadius: radius.md, gap: space.xs },
  bubbleYou: { backgroundColor: color.sunken },
  bubbleThem: { backgroundColor: color.brandSoft },
});
