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

/** `row`: one line of quiet buttons for a list; `main` makes one row's button the page's main action. */
export function OrderActions({ orderId, status, layout = "card", main = false }: { orderId: string; status: string; layout?: "card" | "row"; main?: boolean }) {
  const row = layout === "row";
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
    <div className={`flex gap-2 ${row ? "xl:justify-end" : ""}`}>
      {error && (
        <p role="alert" className="self-center text-xs text-danger">
          {error}
        </p>
      )}
      {actions.map(({ label, status: s, variant, icon: Icon }) => (
        <button
          key={s}
          disabled={isPending}
          onClick={() => run(s)}
          className={`press flex items-center justify-center gap-1.5 text-sm font-semibold rounded-pill whitespace-nowrap h-11 xl:h-10 disabled:opacity-50 ${
            row ? "px-4" : variant === "primary" ? "flex-1 px-3" : "px-3"
          } ${row && variant === "primary" && !main ? "bg-brand-soft text-brand-strong hover:bg-brand hover:text-on-ink" : variantClasses[variant]}`}
        >
          {/* Four columns on a tablet leave no room for the second icon. */}
          <Icon size={16} className={`shrink-0 ${!row && variant === "danger" ? "lg:max-xl:hidden" : ""}`} aria-hidden />
          {isPending ? "Saving…" : label}
        </button>
      ))}
    </div>
  );
}
