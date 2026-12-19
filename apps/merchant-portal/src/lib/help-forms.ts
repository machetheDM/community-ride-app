/**
 * Pure parsers for the admin's help-article and support forms (ADR 0013). No database
 * import, so each is unit-tested on its own.
 */

import type { FormResult } from "./event-forms";

export const AUDIENCES = ["CUSTOMER", "OPERATOR", "BOTH"] as const;
export type Audience = (typeof AUDIENCES)[number];

export const TITLE_MAX = 120;
export const BODY_MAX = 2000;
export const EXAMPLES_MAX = 12;
export const REPLY_MAX = 2000;

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** "Booking a ride" -> "booking-a-ride". */
export function slugify(title: string): string {
  return title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

export interface ArticleInput {
  articleId: string | null;
  /** The version the admin was editing: an edit to a newer one is refused, not overwritten. */
  version: number | null;
  title: string;
  slug: string;
  body: string;
  examples: string[];
  audience: Audience;
}

/** A new article, or an edit of one. Example questions are one per line. */
export function parseArticleForm(input: Record<string, unknown>): FormResult<ArticleInput> {
  const errors: Record<string, string> = {};
  const articleId = text(input.articleId) || null;
  if (articleId && articleId.length > 64) errors.articleId = "Which article?";
  const versionText = text(input.version);
  const version = versionText ? Number(versionText) : null;
  if (articleId && !(Number.isInteger(version) && (version as number) > 0)) errors.version = "Reload the page and edit again";

  const title = text(input.title);
  if (title.length < 3) errors.title = "Give it a title people would recognise";
  if (title.length > TITLE_MAX) errors.title = `At most ${TITLE_MAX} characters`;
  const slug = slugify(text(input.slug) || title);
  if (!slug) errors.slug = "Letters or numbers, please";

  const body = text(input.body);
  if (body.length < 20) errors.body = "Say what a person needs to know, in a few sentences";
  if (body.length > BODY_MAX) errors.body = `At most ${BODY_MAX} characters: split it into two articles`;

  const examples = [
    ...new Set(
      text(input.examples)
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
    ),
  ];
  if (examples.length === 0) errors.examples = "Add at least one question people ask, one per line";
  if (examples.length > EXAMPLES_MAX) errors.examples = `At most ${EXAMPLES_MAX} questions`;
  if (examples.some((e) => e.length > 200)) errors.examples = "Each question at most 200 characters";

  const audience = text(input.audience);
  if (!(AUDIENCES as readonly string[]).includes(audience)) errors.audience = "Who is it for?";

  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { articleId, version, title, slug, body, examples, audience: audience as Audience } };
}

export interface ApproveInput {
  articleId: string;
  version: number;
  approve: boolean;
}

/** Approve the exact version the admin read, or take an approved article back to draft. */
export function parseApproveForm(input: Record<string, unknown>): FormResult<ApproveInput> {
  const errors: Record<string, string> = {};
  const articleId = text(input.articleId);
  if (!articleId || articleId.length > 64) errors.articleId = "Which article?";
  const version = Number(text(input.version));
  if (!Number.isInteger(version) || version < 1) errors.version = "Reload the page";
  const approve = text(input.approve);
  if (approve !== "true" && approve !== "false") errors.approve = "Approve or withdraw";
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { articleId, version, approve: approve === "true" } };
}

export interface ReplyInput {
  ticketId: string;
  message: string;
  close: boolean;
}

/** Our team's answer to a ticket; "close" ends it after this reply. */
export function parseReplyForm(input: Record<string, unknown>): FormResult<ReplyInput> {
  const errors: Record<string, string> = {};
  const ticketId = text(input.ticketId);
  if (!ticketId || ticketId.length > 64) errors.ticketId = "Which question?";
  const message = text(input.message);
  if (message.length < 2) errors.message = "Write the answer";
  if (message.length > REPLY_MAX) errors.message = `At most ${REPLY_MAX} characters`;
  const close = input.close === "on" || input.close === "true";
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { ticketId, message, close } };
}

export function parseCloseForm(input: Record<string, unknown>): FormResult<{ ticketId: string }> {
  const ticketId = text(input.ticketId);
  if (!ticketId || ticketId.length > 64) return { ok: false, errors: { ticketId: "Which question?" } };
  return { ok: true, value: { ticketId } };
}
