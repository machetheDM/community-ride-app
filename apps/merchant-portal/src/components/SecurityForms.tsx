"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { AppCodeInput, RecoveryCodeList, SetUpSquare } from "@/components/SecondStep";
import { changePhone, newRecoveryCodes, type ChangePhoneState, type RecoveryCodesState } from "@/lib/security-actions";

function Submit({ label, intent }: { label: string; intent?: string }) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      name="intent"
      value={intent}
      disabled={pending}
      className="btn-soft disabled:opacity-60 font-semibold text-sm rounded-pill px-5 min-h-11 press"
    >
      {pending ? "Checking…" : label}
    </button>
  );
}

function Refused({ error }: { error?: string }) {
  return error ? (
    <p role="alert" className="text-danger text-sm bg-danger-soft rounded-xl px-3.5 py-2.5">
      {error}
    </p>
  ) : null;
}

/** Opens on a press, so the page does not ask for two codes at once. */
function Opener({ label, children }: { label: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  if (open) return <div className="mt-4 max-w-sm">{children}</div>;
  return (
    <button type="button" onClick={() => setOpen(true)} className="mt-4 btn-soft font-semibold text-sm rounded-pill px-5 min-h-11 press">
      {label}
    </button>
  );
}

export function ChangePhone() {
  const [state, action] = useActionState<ChangePhoneState, FormData>(changePhone, {});
  const [recovery, setRecovery] = useState(false);
  if (state.done) {
    return <p className="mt-4 text-sm text-ok">Done. Only the new app&apos;s codes work now; delete the old entry from the old phone.</p>;
  }
  return (
    <Opener label="Move to another phone">
      {state.setUp ? (
        <form key="confirm" action={action} className="space-y-4">
          <p className="text-sm text-ink-2">In the app on the new phone, press + and scan this square.</p>
          <SetUpSquare setUp={state.setUp} />
          <AppCodeInput id="new-app-code" label="The 6-digit code the new phone shows" />
          <Refused error={state.error} />
          <Submit intent="confirm" label="Use the new phone" />
        </form>
      ) : (
        <form key="prove" action={action} className="space-y-4">
          <AppCodeInput id="present-app-code" recovery={recovery} label={recovery ? "One of your recovery codes" : "Code from your present app"} />
          <Refused error={state.error} />
          <div className="flex flex-wrap items-center gap-x-4">
            <Submit intent="prove" label="Continue" />
            <button type="button" onClick={() => setRecovery(!recovery)} className="min-h-11 text-sm font-semibold text-brand hover:text-brand-strong">
              {recovery ? "Use the app instead" : "I don't have the old phone"}
            </button>
          </div>
        </form>
      )}
    </Opener>
  );
}

export function RenewRecoveryCodes() {
  const [state, action] = useActionState<RecoveryCodesState, FormData>(newRecoveryCodes, {});
  if (state.codes) {
    return (
      <div className="mt-4 max-w-sm space-y-3">
        <p className="text-sm text-ink-2">Save these now: you will not see them again. The earlier codes no longer work.</p>
        <RecoveryCodeList codes={state.codes} />
      </div>
    );
  }
  return (
    <Opener label="Make new codes">
      <form action={action} className="space-y-4">
        <AppCodeInput id="renew-code" label="Code from your authenticator app" />
        <Refused error={state.error} />
        <Submit label="Make new codes" />
      </form>
    </Opener>
  );
}
