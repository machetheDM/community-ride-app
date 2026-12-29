"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import type { FormState } from "@/lib/event-actions";

function Inner({ label, pendingLabel, tone, disabled }: { label: string; pendingLabel: string; tone: "primary" | "quiet" | "danger"; disabled?: boolean }) {
  const { pending } = useFormStatus();
  const toneClass =
    tone === "primary"
      ? "btn-main"
      : tone === "danger"
        ? "bg-canvas border border-line text-danger hover:bg-danger-soft"
        : "bg-canvas border border-line text-ink-2 hover:bg-surface";
  return (
    <button
      type="submit"
      disabled={pending || disabled}
      className={`inline-flex items-center justify-center min-h-11 px-4 rounded-pill text-sm font-semibold press disabled:opacity-40 ${toneClass}`}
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

/**
 * The admin's reject form: a reason from the fixed list and a quiet danger button, so
 * Approve stays the one black button on the card.
 */
export function PhotoRejectForm({
  action,
  photoId,
  reasons,
  label = "Or reject because",
  button = "Reject",
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  photoId: string;
  reasons: { value: string; label: string }[];
  label?: string;
  button?: string;
}) {
  const [state, formAction] = useActionState<FormState, FormData>(action, {});
  const error = state.errors?.reason ?? state.error;
  return (
    <form action={formAction} className="space-y-2">
      <input type="hidden" name="photoId" value={photoId} />
      <label className="block">
        <span className="block text-xs font-medium text-muted mb-1.5">{label}</span>
        <select
          name="reason"
          required
          defaultValue=""
          aria-invalid={Boolean(error)}
          className="w-full bg-surface border border-line focus:border-ink rounded-lg px-3 py-2.5 text-sm text-ink outline-none transition-colors"
        >
          <option value="" disabled>
            Choose a reason…
          </option>
          {reasons.map((r) => (
            <option key={r.value} value={r.value}>
              {r.label}
            </option>
          ))}
        </select>
      </label>
      <div className="flex items-center gap-3">
        <Inner label={button} pendingLabel="Saving…" tone="danger" />
        {error ? (
          <span role="alert" className="text-xs text-danger">
            {error}
          </span>
        ) : null}
      </div>
    </form>
  );
}
