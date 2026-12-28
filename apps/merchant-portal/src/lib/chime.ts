/**
 * The new-order sound. Drawn with Web Audio, so there is no file to load.
 *
 * A browser stays silent until the person has touched the page, so the first tap
 * anywhere unlocks it, and `soundState` says "blocked" until then rather
 * than claiming a sound nobody will hear.
 */

export type SoundState = "on" | "off" | "blocked";

const KEY = "order-sound";
let context: AudioContext | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());

function wanted(): boolean {
  try {
    return localStorage.getItem(KEY) !== "off";
  } catch {
    return true;
  }
}

export function soundState(): SoundState {
  if (!wanted()) return "off";
  return context?.state === "running" ? "on" : "blocked";
}

/** Call from a tap; outside one, the browser refuses. */
export async function unlockSound(): Promise<void> {
  if (soundState() !== "blocked") return;
  if (!context) {
    if (typeof AudioContext === "undefined") return;
    context = new AudioContext();
    context.onstatechange = tell;
  }
  await context.resume().catch(() => undefined);
  tell();
}

export async function setSound(on: boolean): Promise<void> {
  try {
    localStorage.setItem(KEY, on ? "on" : "off");
  } catch {
    // A browser that keeps nothing still rings until the page is closed.
  }
  if (on) await unlockSound();
  tell();
}

export function onSoundChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Two rising notes, twice. About a second. */
export function ring(): void {
  if (soundState() !== "on" || !context) return;
  const start = context.currentTime + 0.02;
  [784, 1047, 784, 1047].forEach((hertz, i) => {
    const at = start + i * 0.17 + (i > 1 ? 0.2 : 0);
    const note = context!.createOscillator();
    const volume = context!.createGain();
    note.type = "triangle";
    note.frequency.value = hertz;
    volume.gain.setValueAtTime(0.0001, at);
    volume.gain.exponentialRampToValueAtTime(0.6, at + 0.015);
    volume.gain.exponentialRampToValueAtTime(0.0001, at + 0.34);
    note.connect(volume).connect(context!.destination);
    note.start(at);
    note.stop(at + 0.36);
  });
}
