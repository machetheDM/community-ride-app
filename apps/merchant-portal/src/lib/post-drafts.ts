/**
 * The admin's side of the Facebook post drafter (docs/PLAN.md 4.7, ADR 0008).
 *
 * Pure, like poster-reading.ts, so the API's test suite checks it. The rules:
 *  - a post is drafted only for a PUBLISHED event, only when the switch is on,
 *    and at most DRAFTS_PER_EVENT_PER_DAY times a day per event (each draft costs);
 *  - with the switch off the admin writes the post by hand, and approval works the same;
 *  - the model is given the event's own details and its public page, never customer data;
 *  - whatever the admin approves, drafted or typed, goes through the same checks
 *    as a draft (postProblems), and the approved text is stored exactly as it
 *    will be copied, with the event's ?src=fb link;
 *  - a draft is approved only against the details it was drafted from: if the
 *    event has changed since, draft again or write it by hand;
 *  - nothing here posts. There are no Meta credentials; the admin copies the text.
 */
import { createHash } from "node:crypto";
import { cleanPost, postProblems, type PostInput, type ReaderConfig } from "@ride/poster-reader";

export const DRAFTS_PER_EVENT_PER_DAY = 10;

/** What an admin may submit for approval, before cleaning; the post's own limit is tighter. */
const MAX_SUBMITTED = 10_000;

export function draftRefusal(config: ReaderConfig, event: { status: string }, draftsToday: number): string | null {
  if (!config.enabled) return config.reason;
  if (event.status !== "PUBLISHED") return "Only a published event gets a post";
  if (draftsToday >= DRAFTS_PER_EVENT_PER_DAY) return `A post has been drafted ${DRAFTS_PER_EVENT_PER_DAY} times today for this event`;
  return null;
}

/** Where the public event pages are served (the API app). */
export function publicBase(env: Record<string, string | undefined> = process.env): string {
  return (env.PUBLIC_EVENTS_URL ?? "http://localhost:3000").replace(/\/+$/, "");
}

export const eventPageUrl = (base: string, slug: string) => `${base}/e/${slug}`;

/** The Facebook share link: its visits are counted as the "fb" channel in the funnel. */
export const facebookLink = (pageUrl: string) => `${pageUrl}?src=fb`;

export interface PublishedEvent {
  title: string;
  startsAt: Date;
  endsAt: Date | null;
  venueName: string;
  ticketInfo: string | null;
  description: string | null;
}

export function postInputFor(event: PublishedEvent, pageUrl: string): PostInput {
  return { ...event, pageUrl };
}

/** Changes when any detail a post is made from changes. */
export function detailsHash(input: PostInput): string {
  const canonical = JSON.stringify([
    input.title,
    input.startsAt.toISOString(),
    input.endsAt?.toISOString() ?? null,
    input.venueName,
    input.ticketInfo,
    input.description,
    input.pageUrl,
  ]);
  return createHash("sha256").update(canonical).digest("hex");
}

/** Reads a stored draft back; anything but a string `text` is no draft. */
export function storedDraft(json: unknown): string | null {
  if (!json || typeof json !== "object" || Array.isArray(json)) return null;
  const text = (json as Record<string, unknown>).text;
  return typeof text === "string" ? text : null;
}

/**
 * The post as it will be copied: the event's bare page link, if written, becomes
 * the ?src=fb link, and the link is added on its own line if the text lacks it.
 */
export function finalPost(body: string, pageUrl: string): string {
  const link = facebookLink(pageUrl);
  const escaped = pageUrl.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  // nosemgrep: detect-non-literal-regexp -- our own page address, escaped on the line above
  const text = cleanPost(body).replace(new RegExp(`${escaped}(?!\\?src=)`, "g"), link);
  return text.includes(link) ? text : `${text}\n\n${link}`;
}

export type ApprovalResult = { ok: true; text: string } | { ok: false; error: string };

/** Checks what the admin submitted and gives the exact text to store. */
export function parseApproval(text: unknown, input: PostInput): ApprovalResult {
  if (typeof text !== "string") return { ok: false, error: "Write the post first" };
  if (text.length > MAX_SUBMITTED) return { ok: false, error: "The post is far too long" };
  const problems = postProblems(text, input);
  if (problems.length) {
    const first = problems[0];
    return { ok: false, error: `The post ${first.reason}${first.excerpt ? `: "${first.excerpt}"` : ""}` };
  }
  return { ok: true, text: finalPost(text, input.pageUrl) };
}

/**
 * Whether a stored draft may be approved for this event now. A stored row is
 * data, not something to trust: its feature, outcome, event and details are
 * checked again.
 */
export function draftApprovalRefusal(
  call: { feature: string; outcome: string; eventId: string | null; inputSha256: string | null } | null,
  eventId: string,
  currentDetails: string
): string | null {
  if (!call || call.feature !== "post.draft" || call.outcome !== "OK" || call.eventId !== eventId) return "Draft not found";
  if (call.inputSha256 !== currentDetails) return "The event has changed since this draft; draft it again or write it yourself";
  return null;
}
