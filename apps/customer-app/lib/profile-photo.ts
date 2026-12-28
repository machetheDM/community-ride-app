import { useCallback, useState } from "react";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { useFocusEffect } from "expo-router";
import { API_URL } from "@/constants/api";
import { api } from "@/lib/request";
import { authFetch, subscribe, updateSessionUser } from "@/lib/session";

/**
 * The signed-in person's own profile photo. `user.avatar` is the photo's version, not an address:
 * it says that there is a photo and changes with it. The picture itself is fetched with the
 * person's session and kept in memory only, until they sign out. The camera and the cutting to size
 * leave their working copies in the app's own cache folder, which other apps cannot read.
 */

/** The shorter side, in pixels: sharp in the largest circle that shows it, and well under 100 KB to send. */
const SIDE = 512;

let held: { version: string; uri: string } | null = null;
subscribe((session) => {
  if (!session?.user.avatar) held = null;
});

/** The photo as something `Image` can show, or null: none yet, still loading, or no signal. */
export function useOwnPhoto(version: string | null | undefined): string | null {
  const [photo, setPhoto] = useState(held);

  // On every return to the screen, so a photo missed with no signal is asked for again.
  useFocusEffect(useCallback(() => {
    if (!version) return;
    if (held?.version === version) {
      setPhoto(held);
      return;
    }
    let gone = false;
    void (async () => {
      const res = await authFetch(`${API_URL}/api/users/photo`).catch(() => null);
      if (!res?.ok) return;
      const blob = await res.blob();
      const reader = new FileReader();
      reader.onload = () => {
        if (gone) return;
        held = { version, uri: String(reader.result) };
        setPhoto(held);
      };
      reader.readAsDataURL(blob);
    })();
    return () => { gone = true; };
  }, [version]));

  return version && photo?.version === version ? photo.uri : null;
}

export type PhotoSource = "camera" | "library";
export type PhotoOutcome = { done: true } | { done: false; title?: string; message?: string };

/** Takes or chooses a photo, cuts it to size and saves it. `done: false` alone means they changed their mind. */
export async function changePhoto(token: string | null, source: PhotoSource, onChosen: () => void): Promise<PhotoOutcome> {
  let base64: string | undefined;
  try {
    if (source === "camera" && !(await ImagePicker.requestCameraPermissionsAsync()).granted) {
      return { done: false, title: "Camera needed", message: "Allow the camera in your phone's settings, or choose a photo you already have." };
    }
    const options: ImagePicker.ImagePickerOptions = { mediaTypes: ["images"], allowsEditing: true, aspect: [1, 1], quality: 1, exif: false };
    const shot = source === "camera"
      ? await ImagePicker.launchCameraAsync({ ...options, cameraType: ImagePicker.CameraType.front })
      : await ImagePicker.launchImageLibraryAsync(options);
    if (shot.canceled) return { done: false };
    onChosen();
    const picked = await ImageManipulator.manipulate(shot.assets[0].uri).renderAsync();
    const small = Math.min(picked.width, picked.height) <= SIDE
      ? picked
      : await ImageManipulator.manipulate(picked).resize(picked.width < picked.height ? { width: SIDE } : { height: SIDE }).renderAsync();
    base64 = (await small.saveAsync({ format: SaveFormat.JPEG, compress: 0.8, base64: true })).base64;
  } catch {
    base64 = undefined;
  }
  if (!base64) return { done: false, title: "That photo could not be used", message: "Try another one." };

  const res = await api<{ avatar: string }>(token, "/api/users/photo", { method: "PUT", body: { image: base64 } });
  if (!res.ok || !res.data) return { done: false, title: "Photo not saved", message: res.error ?? "Try again." };
  held = { version: res.data.avatar, uri: `data:image/jpeg;base64,${base64}` };
  await updateSessionUser({ avatar: res.data.avatar });
  return { done: true };
}

export async function removePhoto(token: string | null): Promise<PhotoOutcome> {
  const res = await api<{ avatar: null }>(token, "/api/users/photo", { method: "DELETE" });
  if (!res.ok) return { done: false, title: "Photo not removed", message: res.error ?? "Try again." };
  await updateSessionUser({ avatar: null });
  return { done: true };
}
