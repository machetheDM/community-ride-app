"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { Bell, BellOff } from "lucide-react";
import { onSoundChange, ring, setSound, soundState, unlockSound } from "@/lib/chime";

/** Rung again this often while an order nobody accepted is still waiting. */
const AGAIN_MS = 60_000;

/** Rings when an order arrives, on whatever page the store is on. `ids` are the orders not yet accepted. */
export function NewOrderBell({ ids }: { ids: string[] }) {
  const seen = useRef(new Set(ids));
  const waiting = ids.length > 0;

  useEffect(() => {
    // A click, not pointerdown: the sound button must read the state before this changes it.
    const unlock = () => void unlockSound();
    window.addEventListener("click", unlock);
    return () => window.removeEventListener("click", unlock);
  }, []);

  useEffect(() => {
    const arrived = ids.some((id) => !seen.current.has(id));
    seen.current = new Set(ids);
    if (arrived) ring();
  }, [ids]);

  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(ring, AGAIN_MS);
    return () => clearInterval(timer);
  }, [waiting]);

  return null;
}

const LABEL = { on: "Sound on", off: "Sound off", blocked: "Turn sound on" } as const;

/** On the green top of the Orders page. Turning it on plays the sound, so the store knows it. */
export function OrderSoundButton() {
  const state = useSyncExternalStore(onSoundChange, soundState, () => "blocked" as const);
  const press = async () => {
    await setSound(state !== "on");
    if (state !== "on") ring();
  };
  const Icon = state === "on" ? Bell : BellOff;
  return (
    <button
      type="button"
      onClick={() => void press()}
      aria-pressed={state === "on"}
      className="press inline-flex items-center gap-2 min-h-11 px-4 rounded-pill bg-deep-line text-sm font-semibold text-canvas"
    >
      <Icon size={16} aria-hidden /> {LABEL[state]}
    </button>
  );
}
