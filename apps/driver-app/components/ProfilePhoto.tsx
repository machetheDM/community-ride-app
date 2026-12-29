import React, { useState } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { color, space, type } from "@/constants/theme";
import { useAuth } from "@/context/AuthContext";
import { changePhoto, removePhoto, useOwnPhoto, type PhotoOutcome, type PhotoSource } from "@/lib/profile-photo";
import { Alert, ListGroup, ListRow, Sheet } from "@/components/ui";

/** The signed-in person in a circle: their photo, or the first letter of their name until there is one. */
export function OwnFace({ size, tone = "ink", style }: { size: number; tone?: "ink" | "soft"; style?: StyleProp<ViewStyle> }) {
  const { user } = useAuth();
  const uri = useOwnPhoto(user?.avatar);
  const round = { width: size, height: size, borderRadius: size / 2 };
  return (
    <View style={[styles.circle, round, { backgroundColor: tone === "ink" ? color.ink : color.brandSoft }, style]}>
      {uri ? (
        <Image source={{ uri }} style={round} resizeMode="cover" accessibilityIgnoresInvertColors testID="own-photo" />
      ) : (
        <Text style={{ fontSize: Math.round(size * 0.4), fontWeight: "800", color: tone === "ink" ? color.onInk : color.brandStrong }} maxFontSizeMultiplier={1}>
          {user?.name?.charAt(0).toUpperCase() || "?"}
        </Text>
      )}
    </View>
  );
}

/** The circle on the profile. Pressing it takes, chooses or removes the photo. */
export function ProfilePhoto() {
  const { user, token } = useAuth();
  const [open, setOpen] = useState(false);
  const [working, setWorking] = useState<string | null>(null);
  const has = Boolean(user?.avatar);

  // The sheet stays open under the camera: iOS will not open one screen while another is closing.
  async function run(job: Promise<PhotoOutcome>) {
    const outcome = await job;
    setWorking(null);
    if (outcome.done) return setOpen(false);
    if (outcome.title) Alert.alert(outcome.title, outcome.message);
  }
  const choose = (source: PhotoSource) => run(changePhoto(token, source, () => setWorking("Saving your photo…")));
  const remove = () => {
    setWorking("Removing your photo…");
    void run(removePhoto(token));
  };

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        disabled={!user}
        accessibilityRole="button"
        accessibilityLabel={has ? "Your profile photo. Change or remove it" : "Add a profile photo"}
        style={({ pressed }) => pressed && styles.pressed}
        testID="profile-photo"
      >
        <OwnFace size={72} />
        <View style={styles.badge}><Ionicons name="camera" size={15} color={color.ink} /></View>
      </Pressable>

      <Sheet visible={open} title="Your photo" onClose={() => setOpen(false)} locked={working !== null}>
        <View style={styles.top}>
          <OwnFace size={112} />
          <Text style={styles.words}>Only you see this photo. You can change or remove it at any time.</Text>
        </View>
        {working ? (
          <View style={styles.working} accessibilityLiveRegion="polite">
            <ActivityIndicator color={color.brand} />
            <Text style={type.body}>{working}</Text>
          </View>
        ) : (
          <ListGroup style={styles.choices}>
            <ListRow icon="camera-outline" title="Take a photo" onPress={() => void choose("camera")} testID="photo-camera" />
            <ListRow icon="image-outline" title="Choose from your phone" onPress={() => void choose("library")} last={!has} testID="photo-library" />
            {has ? <ListRow icon="trash-outline" title="Remove photo" onPress={remove} destructive last testID="photo-remove" /> : null}
          </ListGroup>
        )}
      </Sheet>
    </>
  );
}

const styles = StyleSheet.create({
  circle: { alignItems: "center", justifyContent: "center", overflow: "hidden" },
  pressed: { transform: [{ scale: 0.96 }] },
  badge: {
    position: "absolute", right: -2, bottom: -2, width: 28, height: 28, borderRadius: 14,
    alignItems: "center", justifyContent: "center", backgroundColor: color.canvas, borderWidth: 1, borderColor: color.line,
  },
  top: { alignItems: "center", gap: space.md, paddingVertical: space.md },
  words: { ...type.body, color: color.muted, textAlign: "center", maxWidth: 280 },
  choices: { marginHorizontal: 0, marginTop: space.md },
  working: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space.md, minHeight: 120 },
});
