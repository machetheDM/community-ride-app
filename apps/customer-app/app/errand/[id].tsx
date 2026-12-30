import React, { useCallback, useEffect, useState } from "react";
import { Image, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { PageGround } from "@/components/brand/PageGround";
import { useAuth } from "@/context/AuthContext";
import { api, sastDateTime } from "@/lib/request";
import { authFetch } from "@/lib/session";
import { API_URL } from "@/constants/api";
import { PHARMACY_SERVICE, SHOPPER_SERVICE } from "@/constants/brand";
import { color, radius, rands, space, type } from "@/constants/theme";
import {
  Alert, Banner, Button, Card, ErrorState, KeyValue, ListGroup, ListRow, Rise, ScreenHeader, SectionHeader, Skeleton, SlideUp, TextField,
} from "@/components/ui";
import { PersonActions } from "@/components/PersonActions";
import { PersonFace } from "@/components/ProfilePhoto";
import { CodeCard, StatusPanel, StepRail } from "@/components/Tracking";
import { headline } from "@/constants/fonts";
import { ERRAND_ORDER, ERRAND_STATUS, ERRAND_STEPS, isOver, ITEM_STATUS, type Errand, type ErrandItem } from "@/lib/errands";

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
  /** What is being sent now: an item's answer, by its id, or the question to the pharmacist. */
  const [sending, setSending] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!token) return; // the saved sign-in is still being read; this runs again once it is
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
    setSending(item.id);
    const res = await api<Errand>(token, `/api/errands/${id}/items/${item.id}`, { method: "PATCH", body: { action: "ANSWER", answer: text } });
    setSending(null);
    if (!res.ok) return Alert.alert("Not sent", res.error ?? "");
    setErrand(res.data);
  }

  async function send() {
    setSending("question");
    const res = await api(token, `/api/errands/${id}/messages`, { method: "POST", body: { message } });
    setSending(null);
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
  if (failed) return <SafeAreaView style={styles.page}><PageGround scene="shops" /><ScreenHeader title={title} onBack={() => router.back()} /><ErrorState message={failed} onRetry={load} /></SafeAreaView>;
  if (!errand) return <SafeAreaView style={styles.page}><PageGround scene="shops" /><ScreenHeader title={title} onBack={() => router.back()} /><View style={styles.content} accessibilityLabel="Loading your errand" accessibilityRole="progressbar"><Skeleton height={84} rounded={radius.xl} /><Skeleton height={210} rounded={radius.xl} /><Skeleton height={170} rounded={radius.xl} /></View></SafeAreaView>;

  const status = ERRAND_STATUS[errand.status];
  const open = !isOver(errand);
  const stopped = errand.status === "CANCELLED" || errand.status === "DECLINED";
  const failedDelivery = errand.delivery?.status === "FAILED" && errand.status === "PACKED";
  // Someone else has the next move: a route runs under the words. Not while it is the customer's.
  const moving = !failedDelivery && ["REQUESTED", "DEPOSIT_CONFIRMED", "PACKED"].includes(errand.status);
  // Who is on it now, face included: the server sends a photo for the same steps and no others.
  const agentAtWork = errand.kind === "SHOPPER" && ["ACCEPTED", "DEPOSIT_CONFIRMED", "PACKED"].includes(errand.status);
  const riderOnJob = ["ASSIGNED", "PICKED_UP", "EN_ROUTE"].includes(errand.delivery?.status ?? "");
  const waitingForAgent = errand.kind === "SHOPPER" && errand.status === "REQUESTED";

  return (
    <SafeAreaView style={styles.page} edges={["top"]}>
      <PageGround scene="shops" />
      <ScreenHeader title={title} onBack={() => router.back()}/>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} tintColor={color.ink} />}
        keyboardShouldPersistTaps="handled"
      >
        <Rise index={0}>
          <StatusPanel title={status.label} off={stopped} moving={moving}>
            {errand.statusLine ? <Text style={styles.line}>{errand.statusLine}</Text> : null}
            {waitingForAgent ? <Text style={styles.line}>Waiting for an Errand Agent to take your list.</Text> : null}
          </StatusPanel>
        </Rise>
        {/* The agent is standing in the shop waiting: their question comes before everything else. */}
        {errand.stores.flatMap((store) => store.items.filter((item) => item.status === "ASKED").map((item) => (
          <SlideUp key={item.id} distance={24}>
            <Card tone="raised" style={{ gap: space.md }}>
              <View style={{ gap: space.xs }}>
                <Text style={type.caps}>Your Errand Agent asks · {store.name}</Text>
                <Text style={type.heading}>{item.quantity} × {item.name}</Text>
                <Text style={[type.body, { color: color.ink }]}>{item.question}</Text>
              </View>
              <TextField label="Your answer" value={answers[item.id] ?? ""} onChangeText={(t) => setAnswers((a) => ({ ...a, [item.id]: t }))} maxLength={300} />
              <Button title="Send answer" size="md" onPress={() => answer(item)} loading={sending === item.id} disabled={!(answers[item.id] ?? "").trim()} />
            </Card>
          </SlideUp>
        )))}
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
        {failedDelivery ? (
          <Banner tone="warn" title="The rider could not deliver" body={`Our team will settle it with you. Your reference is ${errand.reference}.`} />
        ) : null}

        {errand.delivery?.handoverCode ? (
          <CodeCard label="Your handover code" code={errand.delivery.handoverCode}>
            Give it to {errand.delivery.rider?.name ?? "the rider"} at the door, once you have the bags.
          </CodeCard>
        ) : null}

        {agentAtWork || riderOnJob ? (
          <Rise index={1}>
            <Card tone="raised" style={{ gap: space.md }}>
              {agentAtWork ? (
                <View style={styles.person}>
                  <PersonFace face={{ job: "ERRAND", id: errand.id, about: "PAYEE" }} name={errand.payee?.name ?? "Errand Agent"} size={48} />
                  <View style={{ flex: 1 }}>
                    <Text style={type.bodyStrong}>{errand.payee?.name ?? "Your Errand Agent"}</Text>
                    <Text style={type.caption}>Shops your list</Text>
                  </View>
                </View>
              ) : null}
              {riderOnJob && errand.delivery?.rider ? (
                <View style={styles.person}>
                  <PersonFace face={{ job: "ERRAND", id: errand.id, about: "RIDER" }} name={errand.delivery.rider.name} size={48} />
                  <View style={{ flex: 1 }}>
                    <Text style={type.bodyStrong}>{errand.delivery.rider.name}</Text>
                    <Text style={type.caption}>Brings it to your door</Text>
                  </View>
                </View>
              ) : null}
            </Card>
          </Rise>
        ) : null}

        {errand.payee ? (
          <SlideUp distance={24}><Card tone="raised">
            <Text style={type.heading}>
              {errand.status === "DELIVERED" ? "Pay the rest" : errand.deposit.confirmedAt ? "Pay the rest at your door" : `Pay the ${errand.deposit.percent}% deposit`}
            </Text>
            <Text style={[type.caption, styles.muted, { marginTop: space.xs, marginBottom: space.sm }]}>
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
          </Card></SlideUp>
        ) : null}

        {!stopped ? (
          <Rise index={1}>
            <Card tone="raised" style={styles.steps}>
              <Text style={type.overline}>Progress</Text>
              <StepRail steps={ERRAND_STEPS[errand.kind]} at={ERRAND_ORDER.indexOf(errand.status)} finished={errand.status === "DELIVERED"} />
            </Card>
          </Rise>
        ) : null}

        {errand.kind === "PHARMACY" ? (
          <>
            <SectionHeader title="Your order" style={styles.section} titleStyle={styles.sectionTitle} />
            <Card tone="raised">
              <Text style={type.body}>{errand.request}</Text>
              {errand.goods.estimate ? <KeyValue label="Medicine, at the pharmacy's price" value={rands(errand.goods.estimate)} /> : null}
              <KeyValue label="Service fee" value={rands(errand.fees.serviceFee)} />
              <KeyValue label="Delivery, paid to the rider" value={rands(errand.fees.deliveryFee)} />
            </Card>
            {errand.needsPrescription ? (
              errand.scriptSent ? (
                <Banner tone="brand" title={errand.scriptCheckedAt ? "The pharmacist has checked your prescription." : "Prescription sent. The pharmacist will check it."} />
              ) : errand.status === "REQUESTED" ? (
                <Card tone="raised" style={{ gap: space.sm }}>
                  <Text style={type.bodyStrong}>Send your prescription</Text>
                  <Text style={type.caption}>A photo of the script, for the pharmacist only. They check it before pricing your order.</Text>
                  <Button title="Photograph the prescription" size="md" icon="camera" onPress={sendScript} />
                </Card>
              ) : null
            ) : null}
            <SectionHeader title="Ask the pharmacist" style={styles.section} titleStyle={styles.sectionTitle} />
            <Card tone="raised" style={{ gap: space.md }}>
              {(chat?.messages ?? []).map((m) => (
                <SlideUp key={m.id} distance={16} style={[styles.bubble, m.author === "PHARMACY" ? styles.bubbleThem : styles.bubbleYou]}>
                  <Text style={type.caps}>{m.author === "PHARMACY" ? "Pharmacist" : "You"} · {sastDateTime(m.createdAt)}</Text>
                  <Text style={[type.body, { color: color.ink }]}>{m.body}</Text>
                  {m.author === "PHARMACY" ? (
                    <Button
                      title="Report"
                      icon="flag-outline"
                      variant="ghost"
                      size="md"
                      fullWidth={false}
                      style={styles.reportMessage}
                      accessibilityLabel={`Report this message of ${sastDateTime(m.createdAt)}`}
                      testID="report-message"
                      onPress={() =>
                        router.push({ pathname: "/report", params: { kind: "errand", id: errand.id, of: "PHARMACY", person: "PAYEE", about: "this message", messageId: m.id } } as never)
                      }
                    />
                  ) : null}
                </SlideUp>
              ))}
              {open && errand.contactClosed ? (
                <Banner tone="info" title="You blocked the pharmacy" body="Messages and calls are closed. Your order goes on. To write again, unblock it in Profile, under Blocked people." />
              ) : null}
              {open && !errand.contactClosed && chat?.messages.at(-1)?.author === "CUSTOMER" ? (
                <Text style={[type.caption, styles.muted]} accessibilityLiveRegion="polite">Waiting for the pharmacist to answer. The reply shows here, and we will tell you when it comes.</Text>
              ) : null}
              {open && !errand.contactClosed ? (
                <>
                  <TextField label="Your question" value={message} onChangeText={setMessage} multiline maxLength={1000} hint="Only the pharmacist reads and answers it." />
                  <Button title="Send to the pharmacist" variant="secondary" size="md" onPress={send} loading={sending === "question"} disabled={!message.trim()} />
                </>
              ) : null}
            </Card>
          </>
        ) : (
          <>
            <Rise index={2}><Card tone="raised">
              <KeyValue label="Bought so far" value={rands(errand.goods.paidSoFar)} rolls={Number(errand.goods.paidSoFar)} strong />
              <KeyValue label="Estimate when sent" value={Number(errand.goods.estimate) > 0 ? rands(errand.goods.estimate ?? "0") : "No price yet"} />
              <KeyValue label="Shopping fee" value={rands(errand.fees.shopperFee)} />
              <KeyValue label="Delivery, paid to the rider" value={rands(errand.fees.deliveryFee)} />
              {errand.goods.estimateNotice ? <Text style={[type.caption, styles.muted]}>{errand.goods.estimateNotice}</Text> : null}
            </Card></Rise>
            {errand.stores.map((store, n) => (
              <Rise key={store.storeId} index={3 + n} style={{ gap: space.md }}>
                <SectionHeader title={store.name} style={styles.section} titleStyle={styles.sectionTitle} />
                <ListGroup style={{ marginHorizontal: 0 }}>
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
                {errand.slips
                  .filter((s) => s.storeId === store.storeId)
                  .map((s) => (
                    <Slip key={s.id} errandId={errand.id} slipId={s.id} />
                  ))}
              </Rise>
            ))}
          </>
        )}

        {errand.delivery?.rider ? (
          <PersonActions job="errand" id={errand.id} person="RIDER" about="RIDER" name={errand.delivery.rider.name} onBlocked={load} />
        ) : null}
        {errand.kind === "PHARMACY" ? (
          <PersonActions job="errand" id={errand.id} person="PAYEE" about="PHARMACY" name="the pharmacy" blocked={errand.contactClosed} onBlocked={load} />
        ) : errand.acceptedAt ? (
          <PersonActions job="errand" id={errand.id} person="PAYEE" about="AGENT" name={errand.payee?.name ?? "your Errand Agent"} onBlocked={load} />
        ) : null}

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
  content: { paddingHorizontal: space.xl, paddingTop: space.sm, gap: space.md, paddingBottom: space.xxxl },
  line: { ...type.body, fontSize: 14, color: color.ink2 },
  muted: { color: color.muted },
  steps: { gap: space.sm },
  person: { flexDirection: "row", alignItems: "center", gap: space.md },
  section: { paddingHorizontal: 0, marginTop: space.lg, marginBottom: 0 },
  sectionTitle: { ...headline, fontSize: 20, letterSpacing: -0.6 },
  slip: { width: "100%", height: 280, borderRadius: radius.xl, backgroundColor: color.sunken },
  slipWait: { opacity: 0.6 },
  // Yours on the right, the pharmacist's on the left, as in any chat on the phone.
  bubble: { padding: space.md, borderRadius: radius.lg, gap: space.xs, maxWidth: "88%" },
  bubbleYou: { backgroundColor: color.sunken, alignSelf: "flex-end", borderBottomRightRadius: radius.sm },
  reportMessage: { alignSelf: "flex-start", marginLeft: -space.md, marginBottom: -space.sm },
  bubbleThem: { backgroundColor: color.brandSoft, alignSelf: "flex-start", borderBottomLeftRadius: radius.sm },
});
