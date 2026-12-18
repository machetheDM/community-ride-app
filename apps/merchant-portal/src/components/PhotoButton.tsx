"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import type { FormState } from "@/lib/event-actions";

function Inner({ label, pendingLabel, tone, disabled }: { label: string; pendingLabel: string; tone: "primary" | "quiet" | "danger"; disabled?: boolean }) {
  const { pending } = useFormStatus();
  const toneClass =
    tone === "primary"
      ? "bg-ink hover:bg-ink-2 text-on-ink"
      : tone === "danger"
        ? "bg-canvas border border-line text-danger hover:bg-danger-soft"
        : "bg-canvas border border-line text-ink-2 hover:bg-surface";
  return (
    <button
      type="submit"
      disabled={pending || disabled}
      className={`inline-flex items-center justify-center min-h-9 px-3 rounded-lg text-xs font-semibold transition-colors disabled:opacity-40 ${toneClass}`}
    >
      {pending ? pendingLabel : label}
    </button>
  );
}

/**
 * One button posting to a photo Server Action, with the action's error shown beside it. The
 * action re-checks everything; this is not a security boundary.
 */
export function PhotoButton({
  action,
  hidden,
  label,
  pendingLabel = "…",
  tone = "quiet",
  disabled,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  hidden: Record<string, string>;
  label: string;
  pendingLabel?: string;
  tone?: "primary" | "quiet" | "danger";
  disabled?: boolean;
}) {
  const [state, formAction] = useActionState<FormState, FormData>(action, {});
  return (
    <form action={formAction} className="inline-flex flex-col items-start gap-1">
      {Object.entries(hidden).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <Inner label={label} pendingLabel={pendingLabel} tone={tone} disabled={disabled} />
      {state.error ? (
        <span role="alert" className="text-xs text-danger">
          {state.error}
        </span>
      ) : null}
    </form>
  );
}
