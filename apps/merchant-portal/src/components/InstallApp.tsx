"use client";

import { useEffect, useState } from "react";
import { Download } from "lucide-react";

/** Chrome's install offer; not in TypeScript's DOM types, because only Chromium has it. */
type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

/**
 * Holds Chrome's install offer (Android Chrome and desktop Chrome and Edge) until the person
 * asks for it, so "Install on this tablet" can sit in the menu instead of a banner over the
 * page. Where the browser makes no offer (Safari, Firefox, or already installed) it stays
 * null and nothing is shown; the browser's own menu ("Add to home screen") still works.
 */
export function useInstallPrompt() {
  const [offer, setOffer] = useState<InstallPromptEvent | null>(null);
  useEffect(() => {
    const onOffer = (e: Event) => {
      e.preventDefault();
      setOffer(e as InstallPromptEvent);
    };
    const onInstalled = () => setOffer(null);
    window.addEventListener("beforeinstallprompt", onOffer);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onOffer);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);
  const install = async () => {
    if (!offer) return;
    await offer.prompt();
    await offer.userChoice;
    setOffer(null); // an offer can be used once
  };
  return { canInstall: offer !== null, install };
}

export function InstallButton({ onInstall }: { onInstall: () => void }) {
  return (
    <button
      type="button"
      onClick={onInstall}
      className="press w-full flex items-center gap-3 px-3 h-11 rounded-xl text-sm font-medium text-brand-strong hover:bg-brand-soft"
    >
      <Download size={16} strokeWidth={2} aria-hidden />
      Install on this tablet
    </button>
  );
}
