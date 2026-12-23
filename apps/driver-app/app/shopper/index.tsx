import React, { useCallback, useEffect, useState } from "react";
import { Linking, RefreshControl, ScrollView, StyleSheet, Text } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/request";
import { API_URL } from "@/constants/api";
import { SHOPPER_SERVICE } from "@/constants/brand";
import { color, rands, space, type } from "@/constants/theme";
import { Alert, Badge, Banner, Button, Card, EmptyState, ErrorState, ListGroup, ListRow, ScreenHeader, SectionHeader, SkeletonList, TextField } from "@/components/ui";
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
    const s = await api<Standing>(token, "/api/shopper/account");
    if (!s.ok || !s.data) return setFailed(s.error);
    setFailed(null);
    setStanding(s.data);
    if (!s.data.isShopper) return;
    const [w, m] = await Promise.all([api<Errand[]>(token, "/api/errands/available"), api<Errand[]>(token, "/api/errands")]);
    setWaiting(w.data ?? []);
    setMine(m.data ?? []);
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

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

  return (
    <SafeAreaView style={styles.page} edges={["top"]}>
      <ScreenHeader title={SHOPPER_SERVICE} onBack={agent ? undefined : () => router.back()} />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} />}
        keyboardShouldPersistTaps="handled"
      >
        {failed ? (
          <ErrorState message={failed} onRetry={load} />
        ) : standing === null ? (
          <SkeletonList rows={3} />
        ) : !standing.isShopper ? (
          <EmptyState icon="basket-outline" title="Not a shopper yet" body="Our team approves Errand Agents in the portal. Ask them if you are waiting." />
        ) : (
          <>
            <SectionHeader title="Your bank account" />
            <Card>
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
                  <Button title="Save account" size="md" onPress={save} loading={saving} />
                </>
              ) : (
                <Button title="Replace account" size="md" variant="outline" onPress={() => setEditing(true)} />
              )}
            </Card>

            <SectionHeader title="Lists you took" />
            {mine.length === 0 ? (
              <EmptyState compact icon="basket-outline" title="None yet" />
            ) : (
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
            )}

            <SectionHeader title="Waiting for a shopper" />
            {!standing.account ? <Banner tone="warn" title="Save your bank account to take a list." /> : null}
            {waiting.length === 0 ? (
              <EmptyState compact icon="time-outline" title="No lists waiting" body="Pull down to check again." />
            ) : (
              waiting.map((e) => (
                <Card key={e.id}>
                  <Text style={type.heading}>{e.stores.map((s) => s.name).join(" · ")}</Text>
                  {e.stores.map((s) => (
                    <Text key={s.storeId} style={type.body}>
                      {s.name}: {s.items.map((it) => `${it.quantity} × ${it.name}`).join(", ")}
                    </Text>
                  ))}
                  <Text style={[type.caption, styles.muted]}>
                    Shopping fee {rands(e.fees.shopperFee)} · goods about {rands(e.goods.estimate ?? "0")} · {e.deposit.due ? `deposit ${rands(e.deposit.due)}` : "some items for you to price"}
                  </Text>
                  <Button title="Take this list" size="md" onPress={() => accept(e)} disabled={!standing.account} />
                </Card>
              ))
            )}
          </>
        )}
        {agent ? (
          <>
            <Button title="What you owe" variant="ghost" icon="document-text-outline" onPress={() => router.push("/operator" as never)} />
            <Button title="Help" variant="ghost" icon="chatbubble-ellipses-outline" onPress={() => router.push("/help" as never)} />
            <Button title="Blocked people" variant="ghost" icon="ban-outline" onPress={() => router.push("/blocked" as never)} />
            <Button title="Terms of use" variant="ghost" icon="document-text-outline" onPress={() => void Linking.openURL(`${API_URL}/terms`)} />
            <Button title="Sign out" variant="ghost" icon="log-out-outline" onPress={() => signOut()} />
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
});
