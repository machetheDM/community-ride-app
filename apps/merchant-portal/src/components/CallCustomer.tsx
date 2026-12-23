"use client";

import { useState, useTransition } from "react";
import { Phone } from "lucide-react";
import { callCustomerAction } from "@/lib/errand-actions";

/**
 * The call a pharmacist asked for. The number is fetched only on the press and handed to the
 * device's own dialler; it is never printed, or in the page's HTML (R11's rule: no screen shows
 * anyone's full number). A device with nothing to call with shows its own "open with" message.
 */
export function CallCustomer({ errandId }: { errandId: string }) {
  const [error, setError] = useState<string | null>(null);
  const [busy, start] = useTransition();
  return (
    <div>
      <button
        type="button"
        disabled={busy}
        onClick={() =>
          start(async () => {
            const result = await callCustomerAction(errandId);
            setError(result.error ?? null);
            if (result.dial) window.location.href = result.dial;
          })
        }
        className="inline-flex items-center gap-2 bg-surface hover:bg-line text-ink border border-line rounded-pill px-5 min-h-11 text-sm font-semibold press"
      >
        <Phone size={16} aria-hidden /> Call the customer
      </button>
      {error && <p role="alert" className="text-sm text-danger mt-2">{error}</p>}
    </div>
  );
}
