import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import * as Location from "expo-location";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/request";
import { SHOPPER_SERVICE } from "@/constants/brand";
import { color, radius, rands, shadow, space, type } from "@/constants/theme";
import { headline } from "@/constants/fonts";
import { Awning } from "@/components/brand/Awning";
import { ErrandAddress } from "@/components/ErrandAddress";
import { Fact, ShopFront, ShopRoof } from "@/components/ShopFront";
import { Stepper } from "@/components/Stepper";
import { useLightStatusBar } from "@/hooks/useStatusBar";
import {
  Badge, Banner, Button, Card, EmptyState, KeyValue, ListGroup, OptionRow, Rise, RouteRunner, SectionHeader, SkeletonList, SlideUp, TextField,
} from "@/components/ui";
import { shortRands } from "@/lib/stores";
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

/** The fees and the limit, for the front of the shop: the server's figures, never the app's. */
interface Config {
  shopperFeeBase: string;
  orderLimit: string;
  depositPercent: number;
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
  /** The answer before this one, shown while the next is worked out; never what an order is sent on. */
  const [lastQuote, setLastQuote] = useState<Quote | null>(null);
  const [address, setAddress] = useState("");
  const [note, setNote] = useState("");
  const [point, setPoint] = useState<{ lat: number; lng: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [config, setConfig] = useState<Config | null>(null);
  useLightStatusBar();

  useEffect(() => {
    api<Config>(token, "/api/errands/config").then((res) => { if (res.ok) setConfig(res.data); });
  }, [token]);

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
    if (!complexId || lines.length === 0) { setLastQuote(null); return; }
    let live = true;
    const t = setTimeout(async () => {
      const res = await api<Quote>(token, "/api/errands/quote", { method: "POST", body: body() });
      if (live && res.ok) { setQuote(res.data); setLastQuote(res.data); }
    }, 400);
    // An answer for a list that has changed since is dropped, or its total could stand for the new one.
    return () => { live = false; clearTimeout(t); };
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
  const shown = quote ?? lastQuote;

  return (
    <View style={styles.page}>
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <ShopFront name={SHOPPER_SERVICE} about="One list across a complex's shops. An Errand Agent buys it at the till price, and a rider brings it.">
          {config ? (
            <>
              <Fact icon="basket-outline" text={`Shopping fee from ${shortRands(config.shopperFeeBase)}`} />
              <Fact icon="pricetag-outline" text={`Goods up to ${shortRands(config.orderLimit)}`} />
              <Fact icon="wallet-outline" text={`${config.depositPercent}% deposit`} />
            </>
          ) : null}
        </ShopFront>

        <View style={styles.content}>
          <Text style={[type.caption, styles.notice]}>For customers who have finished a ride or delivery with us.</Text>
          {stores === null ? (
            <SkeletonList rows={3} />
          ) : complexes.length === 0 ? (
            <EmptyState icon="storefront-outline" title="No shopping complex yet" body="When a complex's shops join, you can send a list here." />
          ) : (
            <Rise index={0}>
              <SectionHeader title="Which complex" style={styles.section} titleStyle={headline} />
              <ListGroup style={{ marginHorizontal: 0 }}>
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
            </Rise>
          )}

          {complex?.stores.map((store, n) => (
            <Rise key={store.id} index={n}>
              <View style={styles.shop}>
                <View style={styles.shopClip}>
                  <Awning stripes={10} height={18} drop={9} />
                  <View style={styles.shopBody}>
                    <View style={styles.shopSign}>
                      <Text style={styles.shopName} accessibilityRole="header">{store.name}</Text>
                      {store.isOpen ? null : <Badge label="Closed" tone="ink" />}
                    </View>
                    {lines.map((l, index) =>
                      l.storeId !== store.id ? null : (
                        <SlideUp key={l.key} distance={14} style={styles.line}>
                          <View style={{ flex: 1 }}>
                            <Text style={type.bodyStrong}>{l.name}</Text>
                            {unpriced.has(index) ? <Text style={[type.caption, { color: color.warn }]}>No price yet</Text> : null}
                          </View>
                          <Stepper name={l.name} qty={l.quantity} onAdd={() => changeQuantity(l.key, 1)} onRemove={() => changeQuantity(l.key, -1)} />
                        </SlideUp>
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
                    <Button title="Add to list" variant="outline" size="md" icon="add" onPress={() => addLine(store.id)} disabled={!(draft[store.id] ?? "").trim()} />
                  </View>
                </View>
              </View>
            </Rise>
          ))}

          {lines.length > 0 ? (
            <SlideUp distance={24}>
              <Card tone="raised">
                <Text style={[type.heading, headline]} accessibilityRole="header">The estimate</Text>
                {/* The last answer stays, dimmed, while the server works out the next: the card never jumps. */}
                {shown ? (
                  <View style={!quote && { opacity: 0.5 }}>
                    {Number(shown.goodsEstimate) > 0
                      ? <KeyValue label="Goods, from our last records" value={rands(shown.goodsEstimate)} rolls={Number(shown.goodsEstimate)} />
                      : <KeyValue label="Goods" value="No price yet" />}
                    <KeyValue label="Shopping fee" value={rands(shown.shopperFee)} rolls={Number(shown.shopperFee)} />
                    <KeyValue label="Delivery, paid to the rider" value={rands(shown.deliveryFee)} rolls={Number(shown.deliveryFee)} />
                    <KeyValue label="Deposit to the Errand Agent" value={shown.depositDue ? rands(shown.depositDue) : "Once priced"} strong />
                    <Text style={[type.caption, styles.notice]}>{shown.notice}</Text>
                    {shown.unpricedLines.length > 0 ? (
                      <Text style={type.caption}>
                        {shown.unpricedLines.length} item{shown.unpricedLines.length === 1 ? " has" : "s have"} no price yet. Your Errand Agent prices {shown.unpricedLines.length === 1 ? "it" : "them"} first, then you pay the deposit.
                      </Text>
                    ) : null}
                    {shown.overLimit ? <Banner tone="danger" title={shown.overLimit} style={{ marginTop: space.md }} /> : null}
                  </View>
                ) : (
                  <View style={styles.working} accessibilityLabel="Working out the estimate" accessibilityRole="progressbar"><RouteRunner width={180} /></View>
                )}
              </Card>
            </SlideUp>
          ) : null}

          {lines.length > 0 ? (
            <ErrandAddress address={address} onAddress={setAddress} note={note} onNote={setNote} located={point !== null} onLocate={useLocation} />
          ) : null}

          {error ? <Banner tone="danger" title={error} /> : null}
          {complex ? (
            <Button
              title="Send to an Errand Agent"
              onPress={send}
              loading={busy}
              disabled={!quote || Boolean(quote.overLimit) || address.trim().length === 0}
              fullWidth
            />
          ) : null}
          <Text style={[type.caption, styles.notice]}>
            You pay the deposit to the Errand Agent&apos;s own bank account once one accepts, and the rest at your door. We never hold your money.
          </Text>
        </View>
      </ScrollView>
      <ShopRoof onBack={() => router.back()} />
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.surface },
  scroll: { paddingBottom: space.xxxl },
  content: { paddingHorizontal: space.xl, paddingTop: space.lg, gap: space.lg },
  section: { paddingHorizontal: 0, marginTop: 0 },
  // Two views: iOS drops the shadow of a view that clips the awning's corners.
  shop: { borderRadius: radius.xl, backgroundColor: color.canvas, ...shadow.card },
  shopClip: { borderRadius: radius.xl, overflow: "hidden" },
  shopBody: { padding: space.lg, paddingTop: space.md, gap: space.md },
  shopSign: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm },
  shopName: { ...headline, fontSize: 20, lineHeight: 24, letterSpacing: -0.6, color: color.ink, flexShrink: 1 },
  line: { flexDirection: "row", alignItems: "center", gap: space.md },
  working: { height: 56, justifyContent: "center" },
  notice: { color: color.muted },
});
