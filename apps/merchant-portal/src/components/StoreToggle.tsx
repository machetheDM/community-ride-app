"use client";

import { useState, useTransition } from "react";
import { toggleStoreOpen } from "@/lib/actions";

export function StoreToggle({ storeId, storeName, initialOpen }: { storeId: string; storeName: string; initialOpen: boolean }) {
  const [open, setOpen] = useState(initialOpen);
  const [isPending, startTransition] = useTransition();

  const toggle = () => {
    const next = !open;
    setOpen(next);
    startTransition(async () => {
      const result = await toggleStoreOpen(storeId, next);
      // The switch moved before the server answered; put it back if the server
      // refused, so it never shows a state the store is not in.
      if ("error" in result) setOpen(!next);
    });
  };

  return (
    <button
      type="button"
      role="switch"
      aria-checked={open}
      aria-label={`${storeName} takes orders`}
      onClick={toggle}
      disabled={isPending}
      className="press shrink-0 inline-flex items-center justify-end gap-2 h-11 pl-2 rounded-pill disabled:opacity-60"
    >
      <span className={`text-xs font-semibold ${open ? "text-ok" : "text-muted"}`}>{open ? "Open" : "Closed"}</span>
      <span className={`relative shrink-0 inline-flex h-6 w-11 items-center rounded-full transition-colors ${open ? "switch-on" : "bg-line-strong"}`} aria-hidden>
        <span className={`inline-block h-4 w-4 rounded-full bg-canvas shadow transition-transform ${open ? "translate-x-6" : "translate-x-1"}`} />
      </span>
    </button>
  );
}
