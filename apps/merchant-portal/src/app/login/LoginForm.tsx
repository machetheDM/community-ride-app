"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { LogIn, MessageSquare } from "lucide-react";
import { signIn, type SignInState } from "@/lib/actions";

const inputClass =
  "w-full bg-surface border border-line focus:border-ink rounded-xl px-4 h-12 text-base text-ink placeholder-subtle outline-none transition-colors";

function SubmitButton({
  intent,
  idle,
  busy,
  icon: Icon,
}: {
  intent: "send" | "verify";
  idle: string;
  busy: string;
  icon: typeof LogIn;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      name="intent"
      value={intent}
      disabled={pending}
      className="w-full flex items-center justify-center gap-2 bg-ink hover:bg-ink-2 disabled:opacity-60 text-on-ink font-semibold text-sm rounded-pill h-12 press"
    >
      <Icon size={16} />
      {pending ? busy : idle}
    </button>
  );
}

function Message({ state }: { state: SignInState }) {
  if (state.error) {
    return (
      <p role="alert" className="text-danger text-sm bg-danger-soft rounded-xl px-3.5 py-2.5">
        {state.error}
      </p>
    );
  }
  if (state.notice) {
    return (
      <p className="text-ink-2 text-sm bg-brand-soft rounded-xl px-3.5 py-2.5">
        {state.notice}
      </p>
    );
  }
  return null;
}

/**
 * Two steps on one action: the phone number, then the 6-digit code sent to it.
 * The step lives in the action's returned state, so the server decides when the
 * code step is shown and the browser holds nothing but the number typed.
 */
export function LoginForm() {
  const [state, formAction] = useActionState<SignInState, FormData>(signIn, { step: "phone" });

  if (state.step === "code" && state.phone) {
    return (
      <form action={formAction} className="space-y-4">
        <input type="hidden" name="phone" value={state.phone} />
        <div>
          <label htmlFor="code" className="block text-sm font-medium text-ink-2 mb-2">
            Code sent to the number ending {state.phone.slice(-4)}
          </label>
          <input
            id="code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="\d{6}"
            maxLength={6}
            required
            autoFocus
            placeholder="123456"
            className={`${inputClass} tracking-[0.4em] text-center font-mono`}
          />
        </div>

        <Message state={state} />

        <SubmitButton intent="verify" idle="Sign in" busy="Checking…" icon={LogIn} />

        <div className="flex flex-wrap items-center justify-between gap-x-4 text-sm">
          <button type="submit" name="intent" value="send" formNoValidate className="min-h-11 font-semibold text-brand hover:text-brand-strong">
            Send a new code
          </button>
          <button type="submit" name="intent" value="restart" formNoValidate className="min-h-11 text-muted hover:text-ink">
            Use a different number
          </button>
        </div>
      </form>
    );
  }

  return (
    <form action={formAction} className="space-y-4">
      <div>
        <label htmlFor="phone" className="block text-sm font-medium text-ink-2 mb-2">
          Mobile number
        </label>
        <input
          id="phone"
          name="phone"
          type="tel"
          autoComplete="tel"
          required
          defaultValue={state.phone}
          placeholder="Your mobile number"
          className={inputClass}
        />
      </div>

      <Message state={state} />

      <SubmitButton intent="send" idle="Send code" busy="Sending…" icon={MessageSquare} />
    </form>
  );
}
