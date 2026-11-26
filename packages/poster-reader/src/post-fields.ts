/**
 * What the post drafter may say, and nothing else (docs/PLAN.md 4.7, ADR 0008).
 *
 * One field: the post's text. There is no field for a recipient, a page to post
 * to, a time to post at, a price or anything to do, so a model talked into
 * "post this now" or "make the rides free" has nowhere to put it but the text,
 * where the checks in post-check.ts and then a person read it. An answer with
 * any other key is discarded whole.
 */
import { z } from "zod";

/** Bumped whenever the post prompt or this schema changes; recorded on every call (ML-7). */
export const POST_PROMPT_VERSION = "post-draft-v1";

/**
 * What a drafted post is made from: the event's own fields, as published, and
 * its public page. Never customer data. The fields came from a poster (or an
 * admin's typing), so they are untrusted too (PRACTICES ML-5).
 */
export interface PostInput {
  title: string;
  startsAt: Date;
  endsAt: Date | null;
  venueName: string;
  ticketInfo: string | null;
  description: string | null;
  /** The event's public page, without a `?src=` tag: https://…/e/<slug>. */
  pageUrl: string;
}

/** Longest post an admin is offered or may approve, after cleaning. */
export const POST_MAX_LENGTH = 1500;

/** The shape check, before cleaning; generous on purpose, the length rule is POST_MAX_LENGTH. */
export const postAnswerSchema = z.strictObject({
  text: z.string().max(6000),
});

export type PostAnswer = z.infer<typeof postAnswerSchema>;

/** The same schema for Vertex AI's `responseSchema`; a unit test holds the two to the same keys. */
export const POST_RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    text: { type: "STRING", description: "The Facebook post, plain text with line breaks" },
  },
  required: ["text"],
  propertyOrdering: ["text"],
} as const;
