"use client";

import { useState, useTransition } from "react";
import { Check, X, ChefHat, PackageCheck } from "lucide-react";
import { updateOrderStatus } from "@/lib/actions";

interface Action {
  label: string;
  status: string;
  variant: "primary" | "danger" | "neutral";
  icon: typeof Check;
}

const NEXT_ACTIONS: Record<string, Action[]> = {
  PENDING: [
    { label: "Accept", status: "CONFIRMED", variant: "primary", icon: Check },
    { label: "Reject", status: "CANCELLED", variant: "danger", icon: X },
  ],
  CONFIRMED: [
    { label: "Start preparing", status: "PREPARING", variant: "primary", icon: ChefHat },
  ],
  PREPARING: [
    { label: "Ready for pickup", status: "READY_FOR_PICKUP", variant: "primary", icon: PackageCheck },
  ],
};

const variantClasses: Record<Action["variant"], string> = {
  primary: "bg-ink hover:bg-ink-2 text-on-ink",
  danger: "bg-transparent border border-danger/25 text-danger hover:bg-danger-soft",
  neutral: "bg-sunken hover:bg-line-strong text-ink",
};

export function OrderActions({ orderId, status }: { orderId: string; status: string }) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const actions = NEXT_ACTIONS[status];

  if (!actions) {
    return (
      <p className="text-sm text-muted">
        {status === "READY_FOR_PICKUP" ? "Waiting for a rider to collect it" : status === "OUT_FOR_DELIVERY" ? "With the rider" : "Nothing to do"}
      </p>
    );
  }

  const run = (newStatus: string) =>
    startTransition(async () => {
      const result = await updateOrderStatus(orderId, newStatus);
      // The server is the judge; show its refusal rather than pretend it worked.
      setError("error" in result ? result.error : null);
    });

  return (
    <div className="flex flex-wrap gap-2">
      {error && (
        <p role="alert" className="w-full text-xs text-danger">
          {error}
        </p>
      )}
      {actions.map(({ label, status: s, variant, icon: Icon }) => (
        <button
          key={s}
          disabled={isPending}
          onClick={() => run(s)}
          className={`flex items-center gap-2 text-sm font-semibold rounded-lg px-4 h-10 disabled:opacity-50 transition-colors ${variantClasses[variant]}`}
        >
          <Icon size={16} aria-hidden />
          {isPending ? "Saving…" : label}
        </button>
      ))}
    </div>
  );
}
