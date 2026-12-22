import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import * as Location from "expo-location";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/request";
import { SHOPPER_SERVICE } from "@/constants/brand";
import { color, rands, space, type } from "@/constants/theme";
import {
  Banner, Button, Card, EmptyState, IconButton, KeyValue, ListGroup, OptionRow, ScreenHeader, SectionHeader, SkeletonList, TextField,
} from "@/components/ui";
import type { Errand } from "@/lib/errands";

/**
 * One shopping list across a complex's stores, bought by a shopper (backlog R9, ADR 0017).
 *
 * The estimate is step 1: the last price a shopper recorded for each item at that store.
 * The quote answers totals only and which lines have no price yet; the deposit goes
 * straight to the shopper's own account once one accepts.
 */

interface StoreRow {
  id: string;
  name: string;
  isOpen: boolean;
  complex: { id: string | null; name: string } | null;
}

interface Line {
  key: number;
  storeId: string;
  name: string;
  quantity: number;
}

interface Quote {
  goodsEstimate: string;
  unpricedLines: number[];
  /** Null while a line has no price: the agent prices it first. */
  depositDue: string | null;
  shopperFee: string;
  deliveryFee: string;
  overLimit: string | null;
  notice: string;
}

let nextKey = 1;

export default function ShopScreen() {
  const router = useRouter();
  const { token } = useAuth();
  const [stores, setStores] = useState<StoreRow[] | null>(null);
  const [complexId, setComplexId] = useState<string | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [quote, setQuote] = useState<Quote | null>(null);
  const [address, setAddress] = useState("");
  const [note, setNote] = useState("");
  const [point, setPoint] = useState<{ lat: number; lng: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const res = await api<{ items: StoreRow[] } | StoreRow[]>(token, "/api/stores?pageSize=100");
      const list = Array.isArray(res.data) ? res.data : (res.data?.items ?? []);
      setStores(list.filter((s) => s.complex?.id));
    })();
  }, [token]);

  const complexes = useMemo(() => {
    const map = new Map<string, { id: string; name: string; stores: StoreRow[] }>();
    for (const s of stores ?? []) {
      const id = s.complex?.id as string;
      const entry = map.get(id) ?? { id, name: s.complex?.name ?? "Complex", stores: [] };
      entry.stores.push(s);
      map.set(id, entry);
    }
    return [...map.values()];
  }, [stores]);
  const complex = complexes.find((c) => c.id === complexId) ?? null;

  const body = useCallback(
    () => ({ complexId, items: lines.map(({ storeId, name, quantity }) => ({ storeId, name, quantity })) }),
    [complexId, lines]
  );

  // A new estimate whenever the list changes; the server prices it.
  useEffect(() => {
    setQuote(null);
    if (!complexId || lines.length === 0) return;
    const t = setTimeout(async () => {
      const res = await api<Quote>(token, "/api/errands/quote", { method: "POST", body: body() });
      if (res.ok) setQuote(res.data);
    }, 400);
    return () => clearTimeout(t);
  }, [token, complexId, lines, body]);

  function addLine(storeId: string) {
    const name = (draft[storeId] ?? "").trim();
    if (!name) return;
    setLines((ls) => [...ls, { key: nextKey++, storeId, name, quantity: 1 }]);
    setDraft((d) => ({ ...d, [storeId]: "" }));
  }

  function changeQuantity(key: number, by: number) {
    setLines((ls) => ls.flatMap((l) => (l.key !== key ? [l] : l.quantity + by <= 0 ? [] : [{ ...l, quantity: Math.min(99, l.quantity + by) }])));
  }

  async function useLocation() {
    setError(null);
    const perm = await Location.requestForegroundPermissionsAsync();
    if (perm.status !== "granted") {
      setError("Allow location to use where you are, or type your address and the nearest landmark.");
      return;
    }
    const pos = await Location.getCurrentPositionAsync({});
    setPoint({ lat: pos.coords.latitude, lng: pos.coords.longitude });
  }

  async function send() {
    if (!point) return setError("Tap \"Use my location\" so the rider can find you.");
    setBusy(true);
    setError(null);
    const res = await api<Errand>(token, "/api/errands", {
      method: "POST",
      body: { kind: "SHOPPER", ...body(), deliveryAddress: address, deliveryLat: point.lat, deliveryLng: point.lng, addressNote: note || undefined },
    });
    setBusy(false);
    if (!res.ok || !res.data) return setError(res.error);
    router.replace({ pathname: "/errand/[id]", params: { id: res.data.id } });
  }

  const unpriced = new Set(quote?.unpricedLines ?? []);

  return (
    <SafeAreaView style={styles.page} edges={["top"]}>
      <ScreenHeader title={SHOPPER_SERVICE} onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={type.body}>
          Make one list across a complex&apos;s shops. An Errand Agent buys it at the till price, and a rider brings it. For customers who have
          finished a ride or delivery with us.
        </Text>

        {stores === null ? (
          <SkeletonList rows={3} />
        ) : complexes.length === 0 ? (
          <EmptyState icon="storefront-outline" title="No shopping complex yet" body="When a complex's shops join, you can send a list here." />
        ) : (
          <>
            <SectionHeader title="Which complex" />
            <ListGroup>
              {complexes.map((c, i) => (
                <OptionRow
                  key={c.id}
                  grouped
                  last={i === complexes.length - 1}
                  title={c.name}
                  subtitle={`${c.stores.length} shops`}
                  selected={c.id === complexId}
                  onPress={() => {
                    setComplexId(c.id);
                    setLines([]);
                  }}
                />
              ))}
            </ListGroup>
          </>
        )}

        {complex?.stores.map((store) => (
          <Card key={store.id}>
            <Text style={type.heading}>{store.name}</Text>
            {lines.map((l, index) =>
              l.storeId !== store.id ? null : (
                <View key={l.key} style={styles.line}>
                  <View style={{ flex: 1 }}>
                    <Text style={type.bodyStrong}>{l.name}</Text>
                    {unpriced.has(index) ? <Text style={[type.caption, { color: color.warn }]}>no price yet</Text> : null}
                  </View>
                  <IconButton icon="remove" label={`One fewer ${l.name}`} onPress={() => changeQuantity(l.key, -1)} />
                  <Text style={[type.amount, styles.qty]}>{l.quantity}</Text>
                  <IconButton icon="add" label={`One more ${l.name}`} onPress={() => changeQuantity(l.key, 1)} />
                </View>
              )
            )}
            <TextField
              label="Add an item"
              placeholder="Such as: White bread 700g"
              value={draft[store.id] ?? ""}
              onChangeText={(t) => setDraft((d) => ({ ...d, [store.id]: t }))}
              onSubmitEditing={() => addLine(store.id)}
              returnKeyType="done"
              maxLength={80}
            />
            <Button title="Add to list" variant="outline" size="md" icon="add" onPress={() => addLine(store.id)} />
          </Card>
        ))}

        {quote ? (
          <Card tone="raised">
            <Text style={type.heading}>The estimate</Text>
            <KeyValue label="Goods, from our last records" value={rands(quote.goodsEstimate)} />
            <KeyValue label="Shopping fee" value={rands(quote.shopperFee)} />
            <KeyValue label="Delivery, paid to the rider" value={rands(quote.deliveryFee)} />
            <KeyValue label="Deposit to the shopper" value={quote.depositDue ? rands(quote.depositDue) : "Once priced"} strong />
            <Text style={[type.caption, styles.notice]}>{quote.notice}</Text>
            {quote.unpricedLines.length > 0 ? (
              <Text style={type.caption}>{quote.unpricedLines.length} item(s) have no price yet. Your Errand Agent prices them first, then you pay the deposit.</Text>
            ) : null}
            {quote.overLimit ? <Banner tone="danger" title={quote.overLimit} /> : null}
          </Card>
        ) : null}

        {lines.length > 0 ? (
          <Card>
            <Text style={type.heading}>Where to</Text>
            <TextField label="Address" value={address} onChangeText={setAddress} maxLength={300} placeholder="Street, house number" />
            <TextField label="Landmark or note (optional)" value={note} onChangeText={setNote} maxLength={200} />
            <Button title={point ? "Location set" : "Use my location"} variant="secondary" size="md" icon="locate" onPress={useLocation} />
          </Card>
        ) : null}

        {error ? <Banner tone="danger" title={error} /> : null}
        <Button
          title="Send to a shopper"
          onPress={send}
          loading={busy}
          disabled={!quote || Boolean(quote.overLimit) || address.trim().length === 0}
          fullWidth
        />
        <Text style={[type.caption, styles.notice]}>
          You pay the deposit to the shopper&apos;s own bank account once one accepts, and the rest at your door. We never hold your money.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.surface },
  content: { padding: space.lg, gap: space.lg, paddingBottom: space.xxxl },
  line: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingVertical: space.xs },
  qty: { minWidth: 24, textAlign: "center" },
  notice: { color: color.muted },
});
