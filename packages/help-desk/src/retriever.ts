import { tokenize } from "./text";

/**
 * The support chat's retrieval (ADR 0013). The chat never writes an answer: it picks
 * one help article a person approved, and shows it word for word, or it hands the
 * question to a person. Everything that decides which is in this package.
 */

/** An approved article as the retriever sees it. */
export interface HelpDoc {
  id: string;
  slug: string;
  title: string;
  body: string;
  /** Questions people ask that the article answers, written by the admin. */
  examples: string[];
}

export interface Ranked {
  doc: HelpDoc;
  /** The retriever's own score; only comparable within one retriever. */
  score: number;
  /** 0 to 1: how sure the retriever is that this article answers the question. */
  confidence: number;
}

/**
 * Anything that ranks articles for a question. The BM25 baseline is WIRED; a Vertex AI
 * embedding retriever is CONFIGURED behind the same interface (vertex.ts) and has never
 * run, because there is no GCP project.
 */
export interface Retriever {
  readonly name: string;
  rank(question: string, k?: number): Promise<Ranked[]>;
}

export type HandoverReason =
  /** The person asked for a person. */
  | "asked_for_person"
  /** No article matched well enough. */
  | "low_confidence"
  /** There are no approved articles for this person. */
  | "no_articles"
  /** Nothing to match: no words the retriever could use. */
  | "empty";

export type HelpDecision =
  | { kind: "answer"; doc: HelpDoc; confidence: number; retriever: string }
  | { kind: "handover"; reason: HandoverReason; best: Ranked | null; retriever: string };

/**
 * The confidence below which the chat hands over instead of answering. Chosen on the
 * evaluation's dev questions only, by the utility rule in eval/run.ts (a wrong answer
 * costs twice a needless hand-over), and scored on test questions it was not tuned on.
 * The first guess, 0.6, handed over 54% of test questions. Change it only with a new
 * evaluation run, and say so in the pull request.
 */
export const MIN_CONFIDENCE = 0.35;

/** The longest question the chat reads; longer is cut, never refused. */
export const MAX_QUESTION_CHARS = 500;

/**
 * "Can I talk to a person", "I want a human", "call me": the person wants a person,
 * whatever else they wrote. Talking to the driver is not this, so the object of
 * "talk to" or "speak to" must be someone on our side.
 */
const ASKS_FOR_PERSON = new RegExp(
  [
    String.raw`\b(talk|speak|chat)\s+(to|with)\s+(a|an|the|your|some)?\s*(real\s+|actual\s+)?(person|human|agent|someone|somebody|support|team|staff|consultant|manager|people)\b`,
    String.raw`\b(real|actual|live)\s+(person|human|agent)\b`,
    String.raw`\bhuman\b`,
    String.raw`\b(contact|call|phone)\s+(me|support|your team|the team|customer care|customer service)\b`,
    String.raw`\bcustomer\s+(care|service)\b`,
    String.raw`\b(none of (this|these|that)|that did ?n.?t help|not helpful|does ?n.?t help)\b`,
  ].join("|"),
  "i"
);

export function asksForPerson(question: string): boolean {
  return ASKS_FOR_PERSON.test(question);
}

/** Decides what the chat does with one question. Pure apart from the retriever it is given. */
export async function decide(
  retriever: Retriever,
  question: string,
  options: { minConfidence?: number } = {}
): Promise<HelpDecision> {
  const minConfidence = options.minConfidence ?? MIN_CONFIDENCE;
  const q = question.slice(0, MAX_QUESTION_CHARS);
  if (asksForPerson(q)) return { kind: "handover", reason: "asked_for_person", best: null, retriever: retriever.name };
  if (tokenize(q).length === 0) return { kind: "handover", reason: "empty", best: null, retriever: retriever.name };
  const ranked = await retriever.rank(q, 1);
  const best = ranked[0] ?? null;
  if (!best) return { kind: "handover", reason: "no_articles", best: null, retriever: retriever.name };
  if (best.confidence < minConfidence || best.score <= 0) {
    return { kind: "handover", reason: "low_confidence", best, retriever: retriever.name };
  }
  return { kind: "answer", doc: best.doc, confidence: best.confidence, retriever: retriever.name };
}
