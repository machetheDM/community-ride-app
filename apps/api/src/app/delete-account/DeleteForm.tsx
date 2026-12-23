"use client";

import { useState, type FormEvent } from "react";

type Step = "phone" | "code" | "done";
interface Reply {
  success?: boolean;
  error?: string;
  data?: { code?: string };
  blocks?: { code: string; text: string }[];
}

async function post(path: string, body: unknown): Promise<Reply> {
  try {
    const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const reply = (await res.json()) as Reply;
    return res.ok ? reply : { ...reply, success: false, error: reply.error ?? "Something went wrong. Try again." };
  } catch {
    return { success: false, error: "No connection. Check your signal and try again." };
  }
}

const field = "mt-2 block h-13 w-full rounded-xl border border-[#62635F] bg-white px-4 text-lg";
const button = "mt-5 h-13 w-full rounded-full px-6 font-bold text-white disabled:opacity-60";

/** Number, then code, then gone. The last button says what it does; there is no second dialog to click past. */
export function DeleteForm() {
  const [step, setStep] = useState<Step>("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);

  const send = async (e?: FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setErrors([]);
    const reply = await post("/api/auth/request-otp", { phone });
    setBusy(false);
    if (reply.success === false) return setErrors([reply.error ?? "Try again."]);
    // The code itself comes back only from a developer's machine.
    setCode(reply.data?.code ?? "");
    setStep("code");
  };

  const remove = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrors([]);
    const reply = await post("/api/account/delete", { phone, code, from: "web" });
    setBusy(false);
    if (reply.success === false) {
      setCode("");
      return setErrors(reply.blocks?.map((b) => b.text) ?? [reply.error ?? "Try again."]);
    }
    setStep("done");
  };

  if (step === "done") {
    return (
      <div role="status" className="rounded-2xl bg-white p-5">
        <h2 className="text-xl font-bold">Your account is deleted</h2>
        <p className="mt-2">You are signed out on every phone. You can remove the app now.</p>
      </div>
    );
  }

  return (
    <form onSubmit={step === "phone" ? send : remove} className="rounded-2xl bg-white p-5">
      {step === "phone" ? (
        <label className="block font-semibold">
          Your phone number
          <input className={field} type="tel" autoComplete="tel" placeholder="082 123 4567" value={phone} onChange={(e) => setPhone(e.target.value)} required />
        </label>
      ) : (
        <>
          <label className="block font-semibold">
            The 6-digit code we sent you
            <input
              className={field} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6}
              value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} required
            />
          </label>
          <label className="mt-4 flex items-start gap-3">
            <input type="checkbox" className="mt-1 size-5 shrink-0" checked={sure} onChange={(e) => setSure(e.target.checked)} required />
            <span>I understand that my account and history cannot be brought back.</span>
          </label>
        </>
      )}
      <div role="alert">
        {errors.map((text) => <p key={text} className="mt-3 font-semibold text-[#B42318]">{text}</p>)}
      </div>
      {step === "phone" ? (
        <button type="submit" className={`${button} bg-[#141414]`} disabled={busy}>{busy ? "Sending" : "Send me a code"}</button>
      ) : (
        <>
          <button type="submit" className={`${button} bg-[#B42318]`} disabled={busy || !sure || code.length !== 6}>
            {busy ? "Deleting" : "Delete my account"}
          </button>
          <button type="button" className="mt-3 h-11 w-full font-semibold underline" onClick={() => { setStep("phone"); setErrors([]); setCode(""); setSure(false); }}>
            Change the number or get a new code
          </button>
        </>
      )}
    </form>
  );
}
