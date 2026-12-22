import React, { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import * as Location from "expo-location";
import { useAuth } from "@/context/AuthContext";
import { api } from "@/lib/request";
import { PHARMACY_SERVICE } from "@/constants/brand";
import { color, rands, space, type } from "@/constants/theme";
import { Banner, Button, Card, EmptyState, ScreenHeader, SkeletonList, TextField } from "@/components/ui";
import type { Errand } from "@/lib/errands";

/**
 * An order to the partner pharmacy (backlog R10, ADR 0017). What the customer writes is
 * health data: it goes to the pharmacist, encrypted, and the rider never sees it. The
 * pharmacist prices it and answers every question; the app gives no medical advice.
 */

interface Config {
  pharmacyServiceFee: string;
  depositPercent: number;
  pharmacy: { id: string; name: string; isOpen: boolean } | null;
  prescriptionsAccepted: boolean;
}

export default function PharmacyScreen() {
  const router = useRouter();
  const { token } = useAuth();
  const [config, setConfig] = useState<Config | null>(null);
  const [request, setRequest] = useState("");
  const [needsScript, setNeedsScript] = useState(false);
  const [address, setAddress] = useState("");
  const [note, setNote] = useState("");
  const [point, setPoint] = useState<{ lat: number; lng: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Config>(token, "/api/errands/config").then((res) => setConfig(res.data));
  }, [token]);

  async function useLocation() {
    const perm = await Location.requestForegroundPermissionsAsync();
    if (perm.status !== "granted") return setError("Allow location, or type your address and the nearest landmark.");
    const pos = await Location.getCurrentPositionAsync({});
    setPoint({ lat: pos.coords.latitude, lng: pos.coords.longitude });
  }

  async function send() {
    if (!point) return setError("Tap \"Use my location\" so the rider can find you.");
    setBusy(true);
    setError(null);
    const res = await api<Errand>(token, "/api/errands", {
      method: "POST",
      body: { kind: "PHARMACY", request, needsPrescription: needsScript, deliveryAddress: address, deliveryLat: point.lat, deliveryLng: point.lng, addressNote: note || undefined },
    });
    setBusy(false);
    if (!res.ok || !res.data) return setError(res.error);
    router.replace({ pathname: "/errand/[id]", params: { id: res.data.id } });
  }

  return (
    <SafeAreaView style={styles.page} edges={["top"]}>
      <ScreenHeader title={PHARMACY_SERVICE} onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {config === null ? (
          <SkeletonList rows={2} />
        ) : !config.pharmacy ? (
          <EmptyState icon="medkit-outline" title="No pharmacy yet" body="When our partner pharmacy joins, you can order here." />
        ) : (
          <>
            <Text style={type.body}>
              {config.pharmacy.name} prices your order and seals it with the slip inside. A rider brings it; you give them your code at the door.
            </Text>
            {!config.pharmacy.isOpen ? <Banner tone="warn" title="The pharmacy is closed right now." /> : null}
            <Banner tone="info" title="Medicine questions go to the pharmacist" body="Ask them in the order's chat. They may ask to speak to you first. Nothing in this app gives medical advice." />
            <Card>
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
                <View style={{ flex: 1 }}>
                  <Text style={type.bodyStrong}>Needs a prescription</Text>
                  <Text style={type.caption}>
                    {config.prescriptionsAccepted ? "After sending, photograph the script for the pharmacist to check." : "Over-the-counter medicine only for now."}
                  </Text>
                </View>
                <Switch
                  value={needsScript}
                  onValueChange={setNeedsScript}
                  disabled={!config.prescriptionsAccepted}
                  accessibilityLabel="Needs a prescription"
                  trackColor={{ true: color.brand, false: color.lineStrong }}
                />
              </View>
            </Card>
            <Card>
              <Text style={type.heading}>Where to</Text>
              <TextField label="Address" value={address} onChangeText={setAddress} maxLength={300} />
              <TextField label="Landmark or note (optional)" value={note} onChangeText={setNote} maxLength={200} />
              <Button title={point ? "Location set" : "Use my location"} variant="secondary" size="md" icon="locate" onPress={useLocation} />
            </Card>
            <Text style={[type.caption, styles.muted]}>
              You pay the medicine at the pharmacy&apos;s price plus a service fee of {rands(config.pharmacyServiceFee)}: {config.depositPercent}% to the
              pharmacy&apos;s own account once it has priced your order, the rest at your door. The rider&apos;s delivery fee is paid to the rider.
            </Text>
            {error ? <Banner tone="danger" title={error} /> : null}
            <Button
              title="Send to the pharmacy"
              onPress={send}
              loading={busy}
              disabled={request.trim().length < 3 || address.trim().length === 0 || !config.pharmacy.isOpen}
              fullWidth
            />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.surface },
  content: { padding: space.lg, gap: space.lg, paddingBottom: space.xxxl },
  switchRow: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 44 },
  muted: { color: color.muted },
});
