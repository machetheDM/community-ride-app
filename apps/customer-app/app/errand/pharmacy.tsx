import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/request";
import { PHARMACY_SERVICE } from "@/constants/brand";
import { color, rands, size, space, type } from "@/constants/theme";
import { headline } from "@/constants/fonts";
import { DeliveryPlace } from "@/components/DeliveryPlace";
import { useDeliveryPlace } from "@/hooks/useDeliveryPlace";
import { Fact, ShopPage } from "@/components/ShopFront";
import { useLightStatusBar } from "@/hooks/useStatusBar";
import { Banner, Button, Card, EmptyState, Rise, SkeletonList, TextField } from "@/components/ui";
import { shortRands } from "@/lib/stores";
import type { Errand } from "@/lib/errands";

/**
 * An order to the partner pharmacy (backlog R10, ADR 0017). What the customer writes is
 * health data: it goes to the pharmacist, encrypted, and the rider never sees it. The
 * pharmacist prices it and answers every question; the app gives no medical advice.
 */

interface Config {
  pharmacyServiceFee: string;
  depositPercent: number;
  pharmacy: { id: string; name: string; isOpen: boolean; lat: number; lng: number } | null;
  prescriptionsAccepted: boolean;
}

export default function PharmacyScreen() {
  const router = useRouter();
  const { token } = useAuth();
  useLightStatusBar();
  const [config, setConfig] = useState<Config | null>(null);
  const [request, setRequest] = useState("");
  const [needsScript, setNeedsScript] = useState(false);
  const place = useDeliveryPlace();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return; // the saved sign-in is still being read
    api<Config>(token, "/api/errands/config").then((res) => setConfig(res.data));
  }, [token]);

  async function send() {
    if (!place.point) return;
    setBusy(true);
    setError(null);
    const res = await api<Errand>(token, "/api/errands", {
      method: "POST",
      body: { kind: "PHARMACY", request, needsPrescription: needsScript, deliveryAddress: place.text, deliveryLat: place.point.lat, deliveryLng: place.point.lng, addressNote: place.note.trim() || undefined },
    });
    setBusy(false);
    if (!res.ok || !res.data) return setError(res.error);
    router.replace({ pathname: "/errand/[id]", params: { id: res.data.id } });
  }

  const pharmacy = config?.pharmacy ?? null;
  return (
    <ShopPage
      name={PHARMACY_SERVICE}
      picture="pharmacyBag"
      about={pharmacy ? `${pharmacy.name} prices your order and seals it with the slip inside. A rider brings it; you give them your code at the door.` : null}
      facts={config && pharmacy ? (
          <>
            <Fact icon="medkit-outline" text={`Service fee ${shortRands(config.pharmacyServiceFee)}`} />
            <Fact icon="wallet-outline" text={`${config.depositPercent}% deposit once priced`} />
          </>
        ) : null}
      onBack={() => router.back()}
    >
      <View style={styles.content}>
        {config === null ? (
          <SkeletonList rows={2} />
        ) : !pharmacy ? (
          <EmptyState icon="medkit-outline" title="No pharmacy yet" body="When our partner pharmacy joins, you can order here." />
        ) : (
          <>
            {!pharmacy.isOpen ? <Banner tone="warn" title="The pharmacy is closed right now." /> : null}
            <Rise index={0}>
              <Banner tone="info" title="Medicine questions go to the pharmacist" body="Ask them in the order's chat. They may ask to speak to you first. Nothing in this app gives medical advice." />
            </Rise>
            <Rise index={1}>
              <Card tone="raised" style={{ gap: space.md }}>
                <TextField
                  label="What do you need?"
                  value={request}
                  onChangeText={setRequest}
                  multiline
                  maxLength={1000}
                  placeholder="Name, strength and how many"
                  hint="Only the pharmacy reads this. Items that must stay cold, and Schedule 5 and higher medicines, cannot be delivered for now."
                  style={{ minHeight: 96, textAlignVertical: "top" }}
                />
                <View style={styles.switchRow}>
                  {/* The words turn it too: a switch alone is smaller than a thumb. */}
                  <Pressable style={styles.switchText} accessible={false} disabled={!config.prescriptionsAccepted} onPress={() => setNeedsScript((on) => !on)}>
                    <Text style={type.bodyStrong}>Needs a prescription</Text>
                    <Text style={type.caption}>
                      {config.prescriptionsAccepted ? "After sending, photograph the script for the pharmacist to check." : "Over-the-counter medicine only for now."}
                    </Text>
                  </Pressable>
                  <Switch
                    value={needsScript}
                    onValueChange={setNeedsScript}
                    disabled={!config.prescriptionsAccepted}
                    accessibilityLabel="Needs a prescription"
                    trackColor={{ true: color.brand, false: color.lineStrong }}
                  />
                </View>
              </Card>
            </Rise>
            {/* Above what follows, so the suggestions can hang over it. */}
            <Rise index={2} style={{ zIndex: 30 }}>
              <Card tone="raised" style={{ gap: space.md }}>
                <Text style={[type.heading, headline]} accessibilityRole="header">Where to</Text>
                <DeliveryPlace place={place} near={pharmacy} noteHint="The rider reads this at your door. Leave out anything about your medicine." />
              </Card>
            </Rise>
            {error ? <Banner tone="danger" title={error} /> : null}
            <Button
              title="Send to the pharmacy"
              onPress={send}
              loading={busy}
              disabled={request.trim().length < 3 || !place.point || !place.text.trim() || !pharmacy.isOpen}
              fullWidth
            />
            <Text style={[type.caption, styles.muted]}>
              You pay the medicine at the pharmacy&apos;s price plus a service fee of {rands(config.pharmacyServiceFee)}: {config.depositPercent}% to the
              pharmacy&apos;s own account once it has priced your order, the rest at your door. The rider&apos;s delivery fee is paid to the rider.
            </Text>
          </>
        )}
      </View>
    </ShopPage>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: space.xl, paddingTop: space.lg, gap: space.lg },
  switchText: { flex: 1, minHeight: size.touch, justifyContent: "center" },
  switchRow: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 44 },
  muted: { color: color.muted },
});
