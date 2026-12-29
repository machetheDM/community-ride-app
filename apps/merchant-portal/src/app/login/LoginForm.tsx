"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { LogIn, MessageSquare, ShieldCheck } from "lucide-react";
import { signIn, type SignInState } from "@/lib/actions";
import { AppCodeInput, RecoveryCodeList, SetUpSquare } from "@/components/SecondStep";

const inputClass =
  "w-full bg-canvas border border-line-strong focus:border-ink rounded-xl px-4 h-12 text-base text-ink placeholder-muted outline-none transition-colors";

function SubmitButton({
  intent,
  idle,
  busy,
  icon: Icon,
}: {
  intent: "send" | "verify" | "app-code" | "set-up" | "finish";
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
      className="w-full flex items-center justify-center gap-2 btn-main disabled:opacity-60 font-semibold text-sm rounded-pill h-12 press"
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

const restartClass = "min-h-11 text-sm text-muted hover:text-ink";

/** An admin's second step: the code their app shows, or a recovery code when the phone is gone. */
function SecondStepForm({ state, formAction }: { state: SignInState; formAction: (form: FormData) => void }) {
  const [recovery, setRecovery] = useState(false);
  return (
    <form action={formAction} className="space-y-4">
      <AppCodeInput
        id="app-code"
        recovery={recovery}
        label={recovery ? "One of your recovery codes" : "Code from your authenticator app"}
      />
      <Message state={state} />
      <SubmitButton intent="app-code" idle="Sign in" busy="Checking…" icon={LogIn} />
      <div className="flex flex-wrap items-center justify-between gap-x-4 text-sm">
        <button type="button" onClick={() => setRecovery(!recovery)} className="min-h-11 font-semibold text-brand hover:text-brand-strong">
          {recovery ? "Use the app instead" : "I don't have my phone"}
        </button>
        <button type="submit" name="intent" value="restart" formNoValidate className={restartClass}>
          Start again
        </button>
      </div>
    </form>
  );
}

/** The first time an admin signs in: the app is set up before anything opens. */
function SetUpForm({ state, formAction }: { state: SignInState; formAction: (form: FormData) => void }) {
  if (!state.setUp) return null;
  return (
    <form action={formAction} className="space-y-4">
      <div className="text-sm text-ink-2 space-y-1.5">
        <p className="font-semibold text-ink">Admins also need an authenticator app</p>
        <p>Install Google Authenticator, or another one, on your phone. In the app, press + and scan this square.</p>
      </div>
      <SetUpSquare setUp={state.setUp} />
      <AppCodeInput id="set-up-code" label="The 6-digit code the app now shows" />
      <Message state={state} />
      <SubmitButton intent="set-up" idle="Turn it on" busy="Checking…" icon={ShieldCheck} />
      <button type="submit" name="intent" value="restart" formNoValidate className={restartClass}>
        Start again
      </button>
    </form>
  );
}

function RecoveryCodesForm({ state, formAction }: { state: SignInState; formAction: (form: FormData) => void }) {
  return (
    <form action={formAction} className="space-y-4">
      <div className="text-sm text-ink-2 space-y-1.5">
        <p className="font-semibold text-ink">Save these recovery codes now</p>
        <p>
          If you lose your phone, one of them lets you in. Each works once, and you will not see them again. Keep them on
          paper or in a password manager, not only on this phone.
        </p>
      </div>
      <RecoveryCodeList codes={state.recoveryCodes ?? []} />
      <SubmitButton intent="finish" idle="I have saved them" busy="Opening…" icon={LogIn} />
    </form>
  );
}

/**
 * The steps on one action: the phone number, then the 6-digit code sent to it, then
 * an admin's authenticator app. The step lives in the action's returned state, so the server decides when the
 * code step is shown and the browser holds nothing but the number typed.
 */
export function LoginForm() {
  const [state, formAction] = useActionState<SignInState, FormData>(signIn, { step: "phone" });

  if (state.step === "second-step") return <SecondStepForm state={state} formAction={formAction} />;
  if (state.step === "set-up") return <SetUpForm state={state} formAction={formAction} />;
  if (state.step === "recovery-codes") return <RecoveryCodesForm state={state} formAction={formAction} />;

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
