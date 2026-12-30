"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import type { AppSetUp } from "@/lib/second-step";

/** The parts the sign-in page and "Sign-in security" share for an admin's authenticator app (ADR 0023). */

const codeClass =
  "w-full bg-canvas border border-line-strong focus:border-ink rounded-xl px-4 h-12 text-base text-ink placeholder-muted outline-none transition-colors text-center font-mono";

/** Six digits from the app or, when `recovery` is on, one of the recovery codes. */
export function AppCodeInput({ id, label, recovery = false }: { id: string; label: string; recovery?: boolean }) {
  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-ink-2 mb-2">
        {label}
      </label>
      {recovery ? (
        <input
          key="recovery"
          id={id}
          name="code"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          maxLength={40}
          required
          autoFocus
          placeholder="ABCD-EFGH-JKLM-NPQR"
          className={`${codeClass} uppercase`}
        />
      ) : (
        <input
          key="app"
          id={id}
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{6}"
          maxLength={6}
          required
          autoFocus
          placeholder="123456"
          className={`${codeClass} tracking-[0.4em]`}
        />
      )}
    </div>
  );
}

/** The QR code, and the two ways round it: the same phone, and no camera. */
export function SetUpSquare({ setUp }: { setUp: AppSetUp }) {
  return (
    <div>
      <svg
        viewBox={`0 0 ${setUp.size} ${setUp.size}`}
        role="img"
        aria-label="QR code for your authenticator app"
        shapeRendering="crispEdges"
        className="block w-full max-w-[224px] mx-auto rounded-xl bg-canvas text-ink border border-line"
      >
        <path d={setUp.qrPath} fill="currentColor" />
      </svg>
      <details className="mt-2 text-sm text-ink-2">
        <summary className="min-h-11 flex items-center justify-center cursor-pointer font-semibold text-brand hover:text-brand-strong">
          I can&apos;t scan it
        </summary>
        <p>
          On the phone that has the app,{" "}
          <a href={setUp.link} className="font-semibold text-brand underline underline-offset-2">
            open it there
          </a>
          . Or choose &quot;Enter a setup key&quot; in the app and type:
        </p>
        <p className="mt-2 rounded-xl border border-line px-3.5 py-2.5 font-mono text-ink break-words select-all">{setUp.key}</p>
      </details>
    </div>
  );
}

/** Shown once. A copy button, because eight codes copied out by hand are eight chances of a mistake. */
export function RecoveryCodeList({ codes }: { codes: string[] }) {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      <ul className="grid grid-cols-1 gap-1.5 rounded-xl border border-line px-4 py-3 font-mono text-sm text-ink" aria-label="Recovery codes">
        {codes.map((code) => (
          <li key={code} className="text-center">
            {code}
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => navigator.clipboard.writeText(codes.join("\n")).then(() => setCopied(true), () => setCopied(false))}
        className="mt-3 inline-flex items-center gap-2 btn-soft font-semibold text-sm rounded-pill px-5 min-h-11 press"
      >
        {copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
        {copied ? "Copied" : "Copy the codes"}
      </button>
    </div>
  );
}
