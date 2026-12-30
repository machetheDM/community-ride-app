import { useCallback, useEffect, useState } from "react";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { useFocusEffect } from "expo-router";
import { API_URL } from "@/constants/api";
import { api } from "@/lib/request";
import { authFetch, subscribe, updateSessionUser } from "@/lib/session";

/**
 * Profile photos: the person's own, and the other person's on a running job.
 *
 * `user.avatar` is the photo's version, not an address:
 * it says that there is a photo and changes with it. The picture itself is fetched with the
 * person's session and kept in memory only, until they sign out. The camera and the cutting to size
 * leave their working copies in the app's own cache folder, which other apps cannot read. Another
 * person's photo is held by the screen that shows it and goes with it.
 */

/** The shorter side, in pixels: sharp in the largest circle that shows it, and well under 100 KB to send. */
const SIDE = 512;

let held: { version: string; uri: string } | null = null;
subscribe((session) => {
  if (!session?.user.avatar) held = null;
});

/** A photo from our API as something `Image` can show, or null when there is none to show. */
async function fetchPhoto(path: string): Promise<string | null> {
  const res = await authFetch(`${API_URL}${path}`).catch(() => null);
  if (res?.status !== 200) return null; // 204: there is none to show
  const blob = await res.blob();
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });
}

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
    void fetchPhoto("/api/users/photo").then((uri) => {
      if (gone || !uri) return;
      held = { version, uri };
      setPhoto(held);
    });
    return () => { gone = true; };
  }, [version]));

  return version && photo?.version === version ? photo.uri : null;
}

/** The other person on one of your jobs. A ride has one; an order or an errand says which. */
export interface JobFace {
  job: "RIDE" | "ORDER" | "ERRAND";
  id: string;
  about?: "RIDER" | "PAYEE" | "CUSTOMER";
}

/**
 * Their photo, or null: the server sends one only while the job runs, once our team has checked it,
 * and never says why there is none. Pass null once the job is over, so the face goes too.
 */
export function useJobPhoto(face: JobFace | null): string | null {
  const [photo, setPhoto] = useState<{ path: string; uri: string } | null>(null);
  const path = face ? `/api/job-photo?job=${face.job}&id=${encodeURIComponent(face.id)}${face.about ? `&about=${face.about}` : ""}` : null;
  const have = photo !== null && photo.path === path;

  useFocusEffect(useCallback(() => {
    if (!path || have) return;
    let gone = false;
    void fetchPhoto(path).then((uri) => {
      if (!gone && uri) setPhoto({ path, uri });
    });
    return () => { gone = true; };
  }, [path, have]));

  return have ? photo.uri : null;
}

/** Whether the people on your jobs see your photo yet. */
export type PhotoStanding = { state: "NONE" | "PRIVATE" | "WAITING" | "SHOWN" } | { state: "REFUSED"; reason: string };

/** Asked for while `open`. Null while it is loading or could not be read: never guessed. */
export function usePhotoStanding(token: string | null, open: boolean, version: string | null | undefined): PhotoStanding | null {
  const [standing, setStanding] = useState<PhotoStanding | null>(null);
  useEffect(() => {
    setStanding(null);
    if (!open || !version) return;
    let gone = false;
    void api<PhotoStanding>(token, "/api/users/photo/standing").then((res) => {
      if (!gone && res.ok && res.data) setStanding(res.data);
    });
    return () => { gone = true; };
  }, [token, open, version]);
  return standing;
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

  const res = await api<{ avatar: string }>(token, "/api/users/photo", { method: "PUT", body: { image: base64, forJobs: true } });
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
