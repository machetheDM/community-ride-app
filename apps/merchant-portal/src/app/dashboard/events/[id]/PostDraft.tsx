"use client";

import { useState, useTransition } from "react";
import { approveEventPostText, draftEventPost } from "@/lib/post-actions";

export interface DraftView {
  id: string;
  outcome: "OK" | "INVALID" | "ERROR";
  model: string;
  promptVersion: string;
  latencyMs: number;
  inputTokens: number | null;
  outputTokens: number | null;
  costUsd: string | null;
  problem: string | null;
  /** The checked draft, or null when it was set aside or the call failed. */
  text: string | null;
  setAside: { reason: string; excerpt: string }[];
  /** The event's details changed after this draft. */
  stale: boolean;
  createdAt: string;
}

export interface ApprovedView {
  text: string;
  approvedAt: string;
  fromDraft: boolean;
  /** The event's details changed after this approval. */
  stale: boolean;
}

/**
 * The Facebook post on a published event's page (docs/PLAN.md 4.7, ADR 0008).
 * A language model may draft it; the admin edits the text, approves it, and
 * copies it into Facebook by hand. Nothing here posts.
 */
export function PostDraft({
  eventId,
  published,
  refusal,
  draft,
  approved,
  link,
}: {
  eventId: string;
  published: boolean;
  /** Why drafting is not offered right now, or null. */
  refusal: string | null;
  draft: DraftView | null;
  approved: ApprovedView | null;
  /** The event's ?src=fb link, added to the post when it is approved. */
  link: string;
}) {
  const usableDraft = draft && draft.text !== null && !draft.stale ? draft : null;
  const [text, setText] = useState(usableDraft?.text ?? "");
  const [fromDraft, setFromDraft] = useState(usableDraft !== null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  if (!published) return <p className="text-sm text-slate-400">A post is written once the event is published.</p>;

  const askForDraft = () => {
    setError(null);
    setDone(null);
    startTransition(async () => {
      const result = await draftEventPost(eventId);
      if ("error" in result) setError(result.error);
    });
  };

  const approve = () => {
    setError(null);
    setDone(null);
    startTransition(async () => {
      const result = await approveEventPostText(eventId, fromDraft && usableDraft ? usableDraft.id : null, text);
      if ("error" in result) setError(result.error);
      else setDone("Approved. Copy it into the Facebook page below.");
    });
  };

  const copy = async () => {
    if (!approved) return;
    try {
      await navigator.clipboard.writeText(approved.text);
      setDone("Copied.");
    } catch {
      setError("Copying was blocked by the browser; select the text and copy it.");
    }
  };

  return (
    <div className="space-y-4">
      {refusal ? (
        <p className="text-sm text-slate-400">{refusal}. Write the post yourself below.</p>
      ) : (
        <button
          onClick={askForDraft}
          disabled={isPending}
          className="bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-900 font-semibold text-sm rounded-lg px-4 py-2.5"
        >
          {isPending ? "Working…" : draft ? "Draft another Facebook post" : "Draft a Facebook post"}
        </button>
      )}

      {draft && (
        <div className="space-y-2">
          <p className="text-xs text-slate-500">
            Draft {draft.createdAt} · {draft.model} · {draft.promptVersion} · {draft.latencyMs} ms
            {draft.inputTokens !== null ? ` · ${draft.inputTokens} + ${draft.outputTokens} tokens` : ""}
            {draft.costUsd !== null ? ` · $${draft.costUsd}` : " · no price configured"}
          </p>
          {draft.problem && <p className="text-sm text-red-400">{draft.problem}</p>}
          {draft.stale && <p className="text-sm text-amber-400">The event has changed since this draft. Draft again or write it yourself.</p>}
          {draft.setAside.length > 0 && (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3">
              <p className="text-sm font-semibold text-amber-300 mb-1">The draft was set aside, not offered</p>
              <ul className="space-y-1 text-xs text-slate-300">
                {draft.setAside.map((s, i) => (
                  <li key={i}>
                    It {s.reason}
                    {s.excerpt ? (
                      <>
                        : <q className="text-slate-500">{s.excerpt}</q>
                      </>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <div className="space-y-2">
        <label htmlFor="post-text" className="block text-sm text-slate-300">
          {fromDraft && usableDraft ? "The draft: read it, change what is wrong, then approve it" : "The post"}
        </label>
        <textarea
          id="post-text"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
          }}
          rows={7}
          maxLength={1500}
          className="w-full rounded-lg bg-slate-900 border border-slate-700 p-3 text-sm text-slate-100"
          placeholder="What the event is, when and where, the tickets, and an invitation to book a ride."
        />
        <p className="text-xs text-slate-500">
          The event&apos;s Facebook link is added at the end: <code className="text-amber-300 break-all">{link}</code>. Prices,
          dates, times and phone numbers must be the event&apos;s own; no other links, emails or @-tags.
        </p>
        <div className="flex gap-2 flex-wrap">
          <button
            onClick={approve}
            disabled={isPending || !text.trim()}
            className="border border-amber-500 text-amber-400 hover:bg-amber-500/10 disabled:opacity-60 text-sm font-semibold rounded-lg px-4 py-2.5"
          >
            Approve this post
          </button>
          {usableDraft && !fromDraft && (
            <button
              onClick={() => {
                setText(usableDraft.text ?? "");
                setFromDraft(true);
              }}
              className="text-sm text-slate-400 hover:text-amber-400"
            >
              Start again from the draft
            </button>
          )}
          {fromDraft && usableDraft && (
            <button
              onClick={() => {
                setText("");
                setFromDraft(false);
              }}
              className="text-sm text-slate-400 hover:text-amber-400"
            >
              Write it myself instead
            </button>
          )}
        </div>
      </div>

      {approved && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/5 p-3 space-y-2">
          <p className="text-sm font-semibold text-emerald-300">
            Approved {approved.approvedAt} · {approved.fromDraft ? "from a draft" : "written by hand"}
          </p>
          {approved.stale ? (
            <p className="text-sm text-amber-400">The event has changed since this was approved. Approve a post again before you use it.</p>
          ) : (
            <>
              <pre className="whitespace-pre-wrap text-sm text-slate-100 font-sans">{approved.text}</pre>
              <button onClick={copy} className="text-sm text-amber-400 hover:text-amber-300">
                Copy the approved post
              </button>
              <p className="text-xs text-slate-500">Paste it into the Facebook page yourself: nothing here posts to Facebook.</p>
            </>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="text-sm text-red-400">
          {error}
        </p>
      )}
      {done && <p className="text-sm text-emerald-400">{done}</p>}
    </div>
  );
}
