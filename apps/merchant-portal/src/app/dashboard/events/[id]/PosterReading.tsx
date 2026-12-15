"use client";

import { useState, useTransition } from "react";
import { applyPosterReading, readEventPoster } from "@/lib/poster-actions";

export interface ReadingView {
  id: string;
  outcome: "OK" | "INVALID" | "ERROR";
  model: string;
  promptVersion: string;
  latencyMs: number;
  inputTokens: number | null;
  outputTokens: number | null;
  costUsd: string | null;
  problem: string | null;
  stale: boolean;
  applied: boolean;
  createdAt: string;
  rows: { field: string; label: string; current: string; proposed: string | null; applicable: boolean }[];
  setAside: { field: string; reason: string; excerpt: string }[];
}

/**
 * The poster reader on an event's page (docs/PLAN.md 4.3, ADR 0008). The admin
 * reads the poster, compares each proposed field with the poster beside it,
 * ticks what is right and applies it to the draft. Publishing is still the
 * Publish button, after this.
 */
export function PosterReading({
  eventId,
  isDraft,
  refusal,
  reading,
}: {
  eventId: string;
  isDraft: boolean;
  /** Why reading is not offered right now, or null. */
  refusal: string | null;
  reading: ReadingView | null;
}) {
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const applicable = reading?.rows.filter((r) => r.applicable && r.proposed !== null).map((r) => r.field) ?? [];
  const [ticked, setTicked] = useState<string[]>(applicable);

  const read = () => {
    setError(null);
    setDone(null);
    startTransition(async () => {
      const result = await readEventPoster(eventId);
      if ("error" in result) setError(result.error);
    });
  };

  const apply = () => {
    if (!reading) return;
    setError(null);
    startTransition(async () => {
      const result = await applyPosterReading(reading.id, ticked);
      if ("error" in result) setError(result.error);
      else setDone("Applied to the draft. Check the event, then publish it when it is right.");
    });
  };

  const toggle = (field: string) => setTicked((t) => (t.includes(field) ? t.filter((f) => f !== field) : [...t, field]));
  const canApply = reading?.outcome === "OK" && !reading.applied && !reading.stale && isDraft;

  return (
    <div className="space-y-4">
      {refusal ? (
        <p className="text-sm text-muted">{refusal}. The event&apos;s details are typed in by hand.</p>
      ) : (
        <button
          onClick={read}
          disabled={isPending}
          className="bg-ink hover:bg-ink-2 disabled:opacity-60 text-on-ink font-semibold text-sm rounded-lg px-4 py-2.5"
        >
          {isPending ? "Working…" : reading ? "Read the poster again" : "Read the poster"}
        </button>
      )}

      {reading && (
        <div className="space-y-3">
          <p className="text-xs text-muted">
            {reading.createdAt} · {reading.model} · {reading.promptVersion} · {reading.latencyMs} ms
            {reading.inputTokens !== null ? ` · ${reading.inputTokens} + ${reading.outputTokens} tokens` : ""}
            {reading.costUsd !== null ? ` · $${reading.costUsd}` : " · no price configured"}
          </p>

          {reading.problem && <p className="text-sm text-danger">{reading.problem}</p>}
          {reading.stale && <p className="text-sm text-brand">The poster has changed since this reading. Read it again.</p>}
          {reading.applied && <p className="text-sm text-ok">Applied to the draft.</p>}

          {reading.outcome === "OK" && (
            <>
              <p className="text-sm text-ink-2">
                Check each field against the poster. Only ticked fields are applied, and only to the draft.
              </p>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-muted">
                    <th className="py-1 w-8"></th>
                    <th className="py-1">Field</th>
                    <th className="py-1">Read from the poster</th>
                    <th className="py-1">On the draft now</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {reading.rows.map((r) => (
                    <tr key={r.field}>
                      <td className="py-2">
                        {r.applicable && r.proposed !== null && (
                          <input
                            type="checkbox"
                            aria-label={`Apply ${r.label}`}
                            checked={ticked.includes(r.field)}
                            onChange={() => toggle(r.field)}
                            disabled={!canApply}
                          />
                        )}
                      </td>
                      <td className="py-2 text-muted">{r.label}</td>
                      <td className="py-2 text-ink">
                        {r.proposed ?? <span className="text-muted">nothing</span>}
                        {!r.applicable && r.proposed !== null && (
                          <span className="block text-xs text-muted">For checking only: the venue is the partner this event was made under.</span>
                        )}
                      </td>
                      <td className="py-2 text-muted">{r.current || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {reading.setAside.length > 0 && (
                <div className="rounded-lg border border-brand/30 bg-brand-soft p-3">
                  <p className="text-sm font-semibold text-brand mb-1">Set aside, not proposed</p>
                  <ul className="space-y-1 text-xs text-ink-2">
                    {reading.setAside.map((s, i) => (
                      <li key={`${s.field}-${i}`}>
                        <span className="text-muted">{s.field}</span> {s.reason}: <q className="text-muted">{s.excerpt}</q>
                      </li>
                    ))}
                  </ul>
                  <p className="text-xs text-muted mt-2">If the poster really says it, type it in yourself.</p>
                </div>
              )}

              {canApply && (
                <button
                  onClick={apply}
                  disabled={isPending || ticked.length === 0}
                  className="border border-ink text-brand hover:bg-brand-soft disabled:opacity-60 text-sm font-semibold rounded-lg px-4 py-2.5"
                >
                  Apply the ticked fields to the draft
                </button>
              )}
            </>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      {done && <p className="text-sm text-ok">{done}</p>}
    </div>
  );
}
