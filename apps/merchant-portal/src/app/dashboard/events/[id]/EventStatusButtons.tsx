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
          className="press bg-canvas text-ink disabled:opacity-60 font-semibold text-sm rounded-pill min-h-11 px-5"
        >
          Publish
        </button>
      )}
      {status !== "CANCELLED" && (
        <button
          onClick={() => run("CANCELLED")}
          disabled={isPending}
          className="press bg-danger-soft text-danger disabled:opacity-60 text-sm font-semibold rounded-pill min-h-11 px-5"
        >
          Cancel event
        </button>
      )}
      {error && (
        <span role="alert" className="text-sm bg-danger-soft text-danger rounded-lg px-3 py-2">
          {error}
        </span>
      )}
    </div>
  );
}
