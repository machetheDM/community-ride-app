"use client";

import { useState, useTransition } from "react";
import { setEventStatus } from "@/lib/event-actions";

/** Publish a draft, or cancel an event. The server checks every condition again. */
export function EventStatusButtons({ eventId, status }: { eventId: string; status: "DRAFT" | "PUBLISHED" | "CANCELLED" }) {
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const run = (next: "PUBLISHED" | "CANCELLED") => {
    if (next === "CANCELLED" && !window.confirm("Cancel this event? Every trip request and group trip for it is cancelled too.")) {
      return;
    }
    setError(null);
    startTransition(async () => {
      const result = await setEventStatus(eventId, next);
      if ("error" in result) setError(result.error);
    });
  };

  return (
    <div className="flex items-center gap-3 flex-wrap">
      {status === "DRAFT" && (
        <button
          onClick={() => run("PUBLISHED")}
          disabled={isPending}
          className="bg-ok hover:bg-brand-strong disabled:opacity-60 text-on-ink font-semibold text-sm rounded-lg px-4 py-2.5"
        >
          Publish
        </button>
      )}
      {status !== "CANCELLED" && (
        <button
          onClick={() => run("CANCELLED")}
          disabled={isPending}
          className="border border-danger/25 text-danger hover:bg-danger-soft disabled:opacity-60 text-sm font-semibold rounded-lg px-4 py-2.5"
        >
          Cancel event
        </button>
      )}
      {error && (
        <span role="alert" className="text-sm text-danger">
          {error}
        </span>
      )}
    </div>
  );
}
