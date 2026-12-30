import React, { useState } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { color, space, type } from "@/constants/theme";
import { useAuth } from "@/context/AuthContext";
import {
  changePhoto, removePhoto, useJobPhoto, useOwnPhoto, usePhotoStanding,
  type JobFace, type PhotoOutcome, type PhotoSource, type PhotoStanding,
} from "@/lib/profile-photo";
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

/**
 * The other person on a running job in a circle: their photo once our team has checked it, or else
 * the first letter of their name, or `children`. `face` is null once the job is over.
 */
export function PersonFace({ face, name, size, children, style }: { face: JobFace | null; name: string; size: number; children?: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const uri = useJobPhoto(face);
  const round = { width: size, height: size, borderRadius: size / 2 };
  return (
    <View style={[styles.circle, round, { backgroundColor: color.brandSoft }, style]}>
      {uri ? (
        <Image source={{ uri }} style={round} resizeMode="cover" accessible accessibilityLabel={`Photo of ${name}`} accessibilityIgnoresInvertColors testID="job-photo" />
      ) : children ?? (
        <Text style={{ fontSize: Math.round(size * 0.4), fontWeight: "800", color: color.brandStrong }} maxFontSizeMultiplier={1}>
          {name.charAt(0).toUpperCase() || "?"}
        </Text>
      )}
    </View>
  );
}

/** Who sees the photo, in words the server's answer supports. */
function photoWords(standing: PhotoStanding | null): string {
  switch (standing?.state) {
    case "WAITING":
      return "Only you see this photo for now. Our team checks it first. Then the other person on your ride, order or errand sees it while the job is running.";
    case "SHOWN":
      return "The other person on your ride, order or errand sees this photo while the job is running. You can change or remove it at any time.";
    case "REFUSED":
      return `We cannot show this photo: ${standing.reason} Only you see it. You can add another one.`;
    case "PRIVATE":
      return "Only you see this photo. To show it to the other person on your ride, order or errand, add a photo again.";
    default:
      return "Our team checks each photo first. Then the other person on your ride, order or errand sees it while the job is running. You can change or remove it at any time.";
  }
}

/** The circle on the profile. Pressing it takes, chooses or removes the photo. */
export function ProfilePhoto() {
  const { user, token } = useAuth();
  const [open, setOpen] = useState(false);
  const [working, setWorking] = useState<string | null>(null);
  const has = Boolean(user?.avatar);
  const standing = usePhotoStanding(token, open, user?.avatar);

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
          <Text style={styles.words} accessibilityLiveRegion="polite" testID="photo-standing">{photoWords(standing)}</Text>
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
  words: { ...type.body, color: color.muted, textAlign: "center", maxWidth: 300 },
  choices: { marginHorizontal: 0, marginTop: space.md },
  working: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space.md, minHeight: 120 },
});
