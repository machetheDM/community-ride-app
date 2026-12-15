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
    { label: "Start Preparing", status: "PREPARING", variant: "primary", icon: ChefHat },
  ],
  PREPARING: [
    { label: "Mark Ready for Pickup", status: "READY_FOR_PICKUP", variant: "primary", icon: PackageCheck },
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
      <p className="text-xs text-muted italic">
        {status === "READY_FOR_PICKUP" ? "Waiting for a driver to collect…" : "No actions available"}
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
          className={`flex items-center gap-1.5 text-xs font-semibold rounded-lg px-3 py-2 disabled:opacity-50 transition-colors ${variantClasses[variant]}`}
        >
          <Icon size={14} />
          {label}
        </button>
      ))}
    </div>
  );
}
