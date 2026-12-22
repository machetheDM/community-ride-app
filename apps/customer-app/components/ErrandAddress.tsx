import React from "react";
import { Text } from "react-native";
import { Button, Card, TextField } from "@/components/ui";
import { headline } from "@/constants/fonts";
import { space, type } from "@/constants/theme";

/** Where a rider brings it: the address, a landmark, and the phone's own position. */
export function ErrandAddress({ address, onAddress, note, onNote, located, onLocate }: {
  address: string;
  onAddress: (text: string) => void;
  note: string;
  onNote: (text: string) => void;
  located: boolean;
  onLocate: () => void;
}) {
  return (
    <Card tone="raised" style={{ gap: space.md }}>
      <Text style={[type.heading, headline]} accessibilityRole="header">Where to</Text>
      <TextField label="Address" value={address} onChangeText={onAddress} maxLength={300} placeholder="Street, house number" />
      <TextField label="Landmark or note (optional)" value={note} onChangeText={onNote} maxLength={200} />
      <Button title={located ? "Location set" : "Use my location"} variant="secondary" size="md" icon={located ? "checkmark" : "locate"} onPress={onLocate} />
    </Card>
  );
}
