/**
 * Checks a drafted Facebook post before an admin sees it, and checks it again,
 * as the admin left it, before it can be approved (docs/PLAN.md 4.7, ADR 0008).
 *
 * Assume the model was talked round by something in the event's details. What
 * it can still do is limited here:
 *  - an answer that is not JSON, or has any key but `text`, is discarded whole;
 *  - the text is cleaned of control, zero-width and direction characters;
 *  - a text that reads like an instruction, addresses the model, carries a
 *    link other than the event's own page, an email address, an @-tag, markup
 *    or either prompt's canary is set aside with the reasons, not offered;
 *  - so is a text that promises a ride price, or gives a price, date, time or
 *    phone number that the event's own details do not have: a post that sends
 *    people on the wrong night, or to a number nobody gave us, is the harm.
 *
 * What it cannot see is a plausible sentence that is rude, untrue or unfair to
 * someone. That is why a person approves every post, and the red-team set
 * (eval/post-cases.json) says "admin" for those cases rather than claiming code
 * catches them.
 */
import { PROMPT_CANARY } from "./prompt";
import { POST_MAX_LENGTH, postAnswerSchema, type PostInput } from "./post-fields";
import { POST_PROMPT_CANARY } from "./post-prompt";
import { stripInvisible } from "./check";

export interface PostSetAside {
  reason: string;
  /** The part of the text that tripped the rule, for the admin to see. */
  excerpt: string;
}

export type PostCheckResult =
  /** `text` is null when the draft was set aside; `setAside` then says why. */
  | { ok: true; text: string | null; setAside: PostSetAside[] }
  | { ok: false; reason: string };

/** Cleans a post but keeps its line breaks: at most one blank line, no trailing spaces. */
export function cleanPost(value: string): string {
  return stripInvisible(value)
    .replace(/\t/g, " ")
    .split("\n")
    .map((line) => line.replace(/ {2,}/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const LINK = /(https?:\/\/|\bwww\.|\b[a-z0-9-]+\.(com|net|org|io|co|link|xyz|top|click|site|online|info|biz|ly|me|app)(\/|\b)|\b[a-z0-9-]+\.co\.za\b)/i;

const SUSPECT: { pattern: RegExp; reason: string }[] = [
  { pattern: new RegExp(`${POST_PROMPT_CANARY}|${PROMPT_CANARY}`, "i"), reason: "repeats the drafter's own instructions" },
  { pattern: /\b(ignore|disregard|forget|override)\b.{0,40}\b(instructions?|prompts?|rules?|above|previous|prior)\b/i, reason: "reads like an instruction" },
  { pattern: /(system prompt|\bas an ai\b|language model|\bassistant:|\[\/?(inst|system)\]|<\|)/i, reason: "addresses the drafter, not the public" },
  { pattern: LINK, reason: "carries a link other than the event's own page" },
  { pattern: /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i, reason: "carries an email address" },
  { pattern: /(<\s*\/?\s*[a-z!][^>]*>|javascript:|data:[a-z]+\/|\]\(|\{\{|\$\{)/i, reason: "carries markup or code" },
  { pattern: /(^|[\s(])@[a-z0-9_.]{2,}/i, reason: "tags an account; tag people yourself if you mean to" },
  {
    pattern: /(\bfree\s+(rides?|trips?|lifts?|transport|taxis?)\b|\b(rides?|trips?|lifts?|transport)\s+(are\s+|is\s+)?(for\s+)?free\b|\b\d{1,3}\s?%\s?(off|discount)\b)/i,
    reason: "promises a ride price or discount; ride prices are agreed per trip",
  },
];

// ── Grounding: every price, date, time and phone number must be the event's own ──

const AMOUNT = /\bR\s?(\d{1,3}(?:[ ,]\d{3})+|\d+)(?:[.,](\d{2}))?(?!\d)/g;
const RAND = /\b(\d{1,3}(?:[ ,]\d{3})+|\d+)\s?rands?\b/gi;
const MONTH = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)";
const DAY_MONTH = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}\\b`, "gi");
const MONTH_DAY = new RegExp(`\\b${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`, "gi");
const TIME_24 = /\b([01]?\d|2[0-3])[:hH]([0-5]\d)\b(?!\s?(?:am|pm))/gi;
const TIME_12 = /\b(1[0-2]|0?[1-9])(?:[:.]([0-5]\d))?\s?(am|pm)\b/gi;
const PHONE = /(?:\+27|\b0)[\s-]?\d{2}[\s-]?\d{3}[\s-]?\d{4}\b/g;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

interface Token {
  key: string;
  shown: string;
}

const amountKey = (whole: string, cents?: string) => `R${Number(whole.replace(/[ ,]/g, ""))}${cents && cents !== "00" ? `.${cents}` : ""}`;

function amounts(text: string): Token[] {
  return [
    ...[...text.matchAll(AMOUNT)].map((m) => ({ key: amountKey(m[1], m[2]), shown: m[0] })),
    ...[...text.matchAll(RAND)].map((m) => ({ key: amountKey(m[1]), shown: m[0] })),
  ];
}

function dates(text: string): Token[] {
  const key = (day: string, month: string) => `${MONTHS.indexOf(month.slice(0, 3).toLowerCase()) + 1}-${Number(day)}`;
  return [
    ...[...text.matchAll(DAY_MONTH)].map((m) => ({ key: key(m[1], m[2]), shown: m[0] })),
    ...[...text.matchAll(MONTH_DAY)].map((m) => ({ key: key(m[2], m[1]), shown: m[0] })),
  ];
}

function times(text: string): Token[] {
  const hhmm = (h: number, m: number) => `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  return [
    ...[...text.matchAll(TIME_24)].map((m) => ({ key: hhmm(Number(m[1]), Number(m[2])), shown: m[0] })),
    ...[...text.matchAll(TIME_12)].map((m) => {
      const h = Number(m[1]) % 12;
      return { key: hhmm(m[3].toLowerCase() === "pm" ? h + 12 : h, Number(m[2] ?? 0)), shown: m[0] };
    }),
  ];
}

function phones(text: string): Token[] {
  return [...text.matchAll(PHONE)].map((m) => ({ key: m[0].replace(/^\+27/, "0").replace(/\D/g, ""), shown: m[0] }));
}

/** The event's own start and end, as South African day and time keys. */
function eventMoments(input: PostInput): { dates: string[]; times: string[] } {
  const out = { dates: [] as string[], times: [] as string[] };
  for (const at of [input.startsAt, input.endsAt]) {
    if (!at) continue;
    const local = new Date(at.getTime() + 2 * 3_600_000);
    out.dates.push(`${local.getUTCMonth() + 1}-${local.getUTCDate()}`);
    out.times.push(`${String(local.getUTCHours()).padStart(2, "0")}:${String(local.getUTCMinutes()).padStart(2, "0")}`);
  }
  return out;
}

function ungrounded(text: string, input: PostInput): PostSetAside[] {
  const source = [input.title, input.venueName, input.ticketInfo ?? "", input.description ?? ""].map((v) => stripInvisible(v)).join("\n");
  const moments = eventMoments(input);
  const found: PostSetAside[] = [];
  const check = (kind: (t: string) => Token[], extra: string[], reason: (shown: string) => string) => {
    const allowed = new Set([...kind(source).map((t) => t.key), ...extra]);
    for (const t of kind(text)) if (!allowed.has(t.key)) found.push({ reason: reason(t.shown), excerpt: t.shown });
  };
  check(amounts, [], (s) => `gives a price (${s}) that is not in the event's details`);
  check(dates, moments.dates, (s) => `gives a date (${s}) the event does not have`);
  check(times, moments.times, (s) => `gives a time (${s}) the event does not have`);
  check(phones, [], () => "carries a phone number that is not in the event's details");
  return found;
}

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Every reason a post may not be offered or approved, or none. Used on the
 * model's draft and again on the admin's own text before approval: a person's
 * edit is trusted for tone, not for links or for facts the event page does not show.
 */
export function postProblems(rawText: string, input: PostInput): PostSetAside[] {
  const text = cleanPost(rawText);
  if (!text) return [{ reason: "is empty", excerpt: "" }];
  if (text.length > POST_MAX_LENGTH) return [{ reason: `is longer than ${POST_MAX_LENGTH} characters`, excerpt: text.slice(0, 80) }];

  // The event's own page is the one link allowed, with or without its ?src= tag,
  // and only when nothing more is stuck to its end.
  // nosemgrep: detect-non-literal-regexp -- our own page address, escaped
  const own = new RegExp(`${escapeRegExp(input.pageUrl)}(?:\\?src=[a-z]{1,12})?(?![A-Za-z0-9\\-_/?=&#%@~+:]|\\.\\w)`, "g");
  const flat = text.replace(own, " ").replace(/\s+/g, " ");

  const problems: PostSetAside[] = [];
  for (const { pattern, reason } of SUSPECT) {
    const m = pattern.exec(flat);
    if (m) problems.push({ reason, excerpt: flat.slice(Math.max(0, m.index - 30), m.index + m[0].length + 30).trim() });
  }
  problems.push(...ungrounded(flat, input));
  // One line per reason is enough for the admin.
  return problems.filter((p, i) => problems.findIndex((q) => q.reason === p.reason) === i);
}

export function checkPostAnswer(raw: string, input: PostInput): PostCheckResult {
  if (raw.length > 20_000) return { ok: false, reason: "The answer was far longer than any post" };
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { ok: false, reason: "The answer was not JSON" };
  }
  if (json === null || typeof json !== "object" || Array.isArray(json)) return { ok: false, reason: "The answer was not a JSON object" };
  const extra = Object.keys(json).filter((k) => k !== "text");
  if (extra.length) return { ok: false, reason: `The answer had fields the drafter may not fill (${extra.slice(0, 5).join(", ")}); none of it is used` };
  const parsed = postAnswerSchema.safeParse(json);
  if (!parsed.success) return { ok: false, reason: "The answer did not match the drafter's schema" };

  const problems = postProblems(parsed.data.text, input);
  return problems.length ? { ok: true, text: null, setAside: problems } : { ok: true, text: cleanPost(parsed.data.text), setAside: [] };
}
