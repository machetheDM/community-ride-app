import React, { useCallback, useState } from "react";
import { Linking, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { OnGround } from "@/components/brand/PageGround";
import { useAuth } from "@/context/AuthContext";
import { GreenTop } from "@/components/GreenTop";
import { ProfilePhoto } from "@/components/ProfilePhoto";
import { Facts, HomeNote, Quiet, RoundButton, WorkHeading } from "@/components/OperatorKit";
import { Awning } from "@/components/brand/Awning";
import { headline } from "@/constants/fonts";
import { count } from "@/lib/count";
import { maskPhone } from "@/lib/phone";
import { api } from "@/lib/request";
import { API_URL } from "@/constants/api";
import { SHOPPER_SERVICE } from "@/constants/brand";
import { color, rands, shadow, space, type } from "@/constants/theme";
import { Alert, Badge, Button, EmptyState, ErrorState, ListGroup, ListRow, Rise, SkeletonList, TextField } from "@/components/ui";
import { ERRAND_STATUS, type Errand } from "@/lib/errands";

/**
 * The shopper's home (backlog R9, ADR 0017): their own bank account, where customers pay
 * deposits straight, the lists waiting for a shopper, and the ones they took. Only riders an
 * admin has marked as shoppers see lists; the server decides, not this screen.
 */

interface Standing {
  isShopper: boolean;
  account: { last4: string; updatedAt: string } | null;
}

export default function ShopperHome() {
  const router = useRouter();
  const { token, user, signOut } = useAuth();
  // An Errand Agent lands here instead of the tabs, so there is nowhere to go back to.
  const agent = user?.role === "ERRAND_AGENT";
  const [standing, setStanding] = useState<Standing | null>(null);
  const [waiting, setWaiting] = useState<Errand[]>([]);
  const [mine, setMine] = useState<Errand[]>([]);
  const [failed, setFailed] = useState<string | null>(null);
  const [form, setForm] = useState({ bank: "", accountHolder: "", accountNumber: "", branchCode: "" });
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    const s = await api<Standing>(token, "/api/shopper/account");
    if (!s.ok || !s.data) return setFailed(s.error);
    setFailed(null);
    setStanding(s.data);
    if (!s.data.isShopper) return;
    const [w, m] = await Promise.all([api<Errand[]>(token, "/api/errands/available"), api<Errand[]>(token, "/api/errands")]);
    setWaiting(w.data ?? []);
    setMine(m.data ?? []);
  }, [token]);

  // On every return as well: a list just finished moves on.
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  async function save() {
    setSaving(true);
    const res = await api<Standing>(token, "/api/shopper/account", { method: "PUT", body: form });
    setSaving(false);
    if (!res.ok) return Alert.alert("Not saved", res.error ?? "");
    setStanding(res.data);
    setEditing(false);
    setForm({ bank: "", accountHolder: "", accountNumber: "", branchCode: "" });
  }

  async function accept(errand: Errand) {
    const res = await api<Errand>(token, `/api/errands/${errand.id}/accept`, { method: "POST" });
    if (!res.ok || !res.data) return Alert.alert("Not taken", res.error ?? "");
    router.push({ pathname: "/shopper/[id]", params: { id: res.data.id } } as never);
  }

  const ready = standing?.isShopper ?? false;
  const firstName = (user?.name ?? "").split(" ")[0];

  return (
    <SafeAreaView style={styles.page} edges={["top"]}>
      <OnGround scene="shops">
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={refreshing} tintColor={color.live} colors={[color.brand]} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        <GreenTop
          label={firstName ? `${SHOPPER_SERVICE} · ${firstName}` : SHOPPER_SERVICE}
          title={!ready ? "Shopping lists" : waiting.length === 0 ? "No lists waiting" : `${count(waiting.length, "list")} waiting`}
          picture="basket"
          small
          onBack={agent ? undefined : () => router.back()}
          right={<RoundButton icon="chatbubble-ellipses-outline" label="Help" onPress={() => router.push("/help" as never)} />}
        />

        {failed ? (
          <ErrorState message={failed} onRetry={load} />
        ) : standing === null ? (
          <SkeletonList rows={3} />
        ) : !standing.isShopper ? (
          <EmptyState icon="basket-outline" title="Not a shopper yet" body="Our team approves Errand Agents in the portal. Ask them if you are waiting." />
        ) : (
          <>
            {!standing.account ? <HomeNote title="Save your bank account first" body="Customers pay you straight into it, so you need it before you take a list." /> : null}

            {mine.length > 0 ? (
              <>
                <WorkHeading title="Lists you took" />
                <ListGroup>
                  {mine.map((e, i) => (
                    <ListRow
                      key={e.id}
                      last={i === mine.length - 1}
                      icon="basket-outline"
                      title={e.stores.map((s) => s.name).join(", ")}
                      subtitle={`Shopping fee ${rands(e.fees.shopperFee)}`}
                      right={<Badge label={ERRAND_STATUS[e.status].label} tone={ERRAND_STATUS[e.status].tone} />}
                      onPress={() => router.push({ pathname: "/shopper/[id]", params: { id: e.id } } as never)}
                    />
                  ))}
                </ListGroup>
              </>
            ) : null}

            <WorkHeading title="Waiting for a shopper" />
            {waiting.length === 0 ? (
              <Quiet picture="shoppingList" title="No lists right now" body="Pull down to check again." />
            ) : (
              waiting.map((e, i) => (
                <Rise key={e.id} index={i} style={styles.list}>
                  <Awning stripes={15} height={20} drop={9} />
                  <View style={styles.listBody}>
                    <View style={styles.listTop}>
                      <Text style={styles.listTitle}>{e.stores.map((s) => s.name).join(", ")}</Text>
                      <Text style={styles.fee} accessibilityLabel={`Shopping fee ${rands(e.fees.shopperFee)}`}>{rands(e.fees.shopperFee)}</Text>
                    </View>
                    {e.stores.map((s) => (
                      <Text key={s.storeId} style={type.body}>
                        {e.stores.length > 1 ? `${s.name}: ` : ""}{s.items.map((it) => `${it.quantity} × ${it.name}`).join(", ")}
                      </Text>
                    ))}
                    <View style={{ marginTop: space.md }}>
                      <Facts facts={[
                        ...(Number(e.goods.estimate ?? 0) > 0 ? [{ text: `Goods about ${rands(e.goods.estimate ?? "0")}` }] : []),
                        { text: e.deposit.due ? `Deposit ${rands(e.deposit.due)}` : "Some items for you to price" },
                      ]} />
                    </View>
                    <Button title="Take this list" onPress={() => accept(e)} disabled={!standing.account} />
                  </View>
                </Rise>
              ))
            )}

            <WorkHeading title="Your bank account" />
            <View style={styles.card}>
              <Text style={type.body}>
                {standing.account ? `Saved, ending ${standing.account.last4}.` : "Not saved yet."} Customers pay the deposit and the rest straight into it.
                You confirm each in the app. Only the customer of a list you take sees it, until the list is done.
              </Text>
              {editing || !standing.account ? (
                <>
                  <TextField label="Bank" value={form.bank} onChangeText={(bank) => setForm((f) => ({ ...f, bank }))} maxLength={60} />
                  <TextField label="Account holder" value={form.accountHolder} onChangeText={(accountHolder) => setForm((f) => ({ ...f, accountHolder }))} maxLength={80} />
                  <TextField label="Account number" value={form.accountNumber} onChangeText={(accountNumber) => setForm((f) => ({ ...f, accountNumber }))} keyboardType="number-pad" maxLength={13} />
                  <TextField label="Branch code" value={form.branchCode} onChangeText={(branchCode) => setForm((f) => ({ ...f, branchCode }))} keyboardType="number-pad" maxLength={6} />
                  <Button title="Save account" size="md" variant="secondary" onPress={save} loading={saving} />
                </>
              ) : (
                <Button title="Replace account" size="md" variant="outline" onPress={() => setEditing(true)} />
              )}
            </View>
          </>
        )}
        {agent ? (
          <>
            <WorkHeading title="Your account" />
            <View style={styles.me}>
              <ProfilePhoto />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={type.title}>{user?.name}</Text>
                <Text style={[type.body, { color: color.muted }]}>{maskPhone(user?.phone)}</Text>
              </View>
            </View>
            <ListGroup>
              <ListRow icon="document-text-outline" title="What you owe" subtitle="Your fees and payments" onPress={() => router.push("/operator" as never)} />
              <ListRow icon="ban-outline" title="Blocked people" subtitle="See who you blocked, and undo it" onPress={() => router.push("/blocked" as never)} />
              <ListRow icon="document-text-outline" title="Terms of use" onPress={() => void Linking.openURL(`${API_URL}/terms`)} />
              <ListRow icon="shield-checkmark-outline" title="Privacy policy" onPress={() => void Linking.openURL(`${API_URL}/privacy`)} />
              <ListRow icon="log-out-outline" title="Sign out" subtitle="On this phone only" onPress={() => signOut()} />
              <ListRow icon="trash-outline" title="Delete my account" subtitle="Your account and your information, for good" onPress={() => router.push("/delete-account" as never)} destructive last testID="open-delete-account" />
            </ListGroup>
          </>
        ) : null}
      </ScrollView>
      </OnGround>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.deep },
  scroll: { flex: 1 },
  content: { paddingBottom: space.xxxl },
  me: { flexDirection: "row", alignItems: "center", gap: space.lg, paddingHorizontal: space.xl, paddingBottom: space.lg },
  card: { marginHorizontal: space.xl, padding: space.xl, borderRadius: 28, backgroundColor: color.canvas, gap: space.md, ...shadow.card },
  // White on the grey page without a shadow: iOS drops the shadow of a view that clips, and the awning needs the clip.
  list: { marginHorizontal: space.xl, marginBottom: space.md, borderRadius: 26, overflow: "hidden", backgroundColor: color.canvas },
  listBody: { paddingHorizontal: 18, paddingBottom: 18, paddingTop: space.sm },
  listTop: { flexDirection: "row", alignItems: "baseline", gap: space.md, marginBottom: 2 },
  listTitle: { ...headline, flex: 1, fontSize: 19, lineHeight: 24, letterSpacing: -0.5, color: color.ink },
  fee: { ...headline, fontSize: 24, lineHeight: 29, letterSpacing: -0.9, color: color.ink },
});
