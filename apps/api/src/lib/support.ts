import { recordAuditStrict } from "@ride/db";
import { decryptField, encryptField } from "@ride/db/crypto";
import {
  audiencesFor,
  Bm25Retriever,
  decide,
  helpRetrieverConfig,
  MIN_CONFIDENCE,
  VertexEmbeddingRetriever,
  vertexEmbedder,
  type HelpDecision,
  type HelpDoc,
  type Retriever,
} from "@ride/help-desk";
import { prisma } from "@/lib/prisma";
import { ConcealedRecordError, ConflictError } from "@/lib/errors";
import type { ActiveUser } from "@/lib/auth";

/**
 * The support chat (ADR 0013). The chat never writes an answer: it shows one help
 * article an admin approved, word for word, or offers to send the question to a
 * person. Only APPROVED articles for the caller's audience are ever read here; a
 * DRAFT never leaves the database through this file.
 *
 * Questions are not stored. A question becomes a record only when the person
 * chooses to send it to our team, and then its words are encrypted (POPIA, threat
 * model SC-3).
 */

/** The roles that use the chat: the people in the two apps. */
export const SUPPORT_ROLES = ["CUSTOMER", "DRIVER", "RIDER"] as const;

/** Open tickets one person may have at a time; more to say goes on an open one. */
export const MAX_OPEN_TICKETS = 3;

export const SUPPORT_MESSAGE_MIN = 2;
export const SUPPORT_MESSAGE_MAX = 1000;

export function audienceOf(role: string): "CUSTOMER" | "OPERATOR" {
  return role === "CUSTOMER" ? "CUSTOMER" : "OPERATOR";
}

/** What is approved for this caller right now, and nothing else. */
export async function approvedArticlesFor(role: string): Promise<HelpDoc[]> {
  const audiences = audiencesFor(role);
  if (audiences.length === 0) return [];
  return prisma.helpArticle.findMany({
    where: { status: "APPROVED", audience: { in: audiences } },
    select: { id: true, slug: true, title: true, body: true, examples: true },
    orderBy: { slug: "asc" },
  });
}

let vertexCache: { key: string; retriever: Retriever } | null = null;

/**
 * BM25 unless the Vertex retriever is configured (CONFIGURED, never run). The Vertex
 * one embeds every article, so it is kept until the approved set changes.
 */
async function retrieverFor(docs: HelpDoc[]): Promise<{ retriever: Retriever; minConfidence: number }> {
  const config = helpRetrieverConfig(process.env);
  if (config.kind === "bm25") return { retriever: new Bm25Retriever(docs), minConfidence: MIN_CONFIDENCE };
  const key = docs.map((d) => `${d.id}:${d.title}:${d.body.length}`).join("|");
  if (vertexCache?.key !== key) {
    const { GoogleAuth } = await import("google-auth-library");
    const auth = new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] });
    const token = async () => (await auth.getAccessToken()) ?? "";
    vertexCache = { key, retriever: new VertexEmbeddingRetriever(docs, vertexEmbedder(config, token)) };
  }
  return { retriever: vertexCache.retriever, minConfidence: config.minConfidence };
}

export interface AskAnswer {
  kind: "answer";
  article: { id: string; title: string; body: string };
  confidence: number;
}

export interface AskHandover {
  kind: "handover";
  reason: "asked_for_person" | "low_confidence" | "empty";
}

export async function askHelp(user: ActiveUser, question: string): Promise<AskAnswer | AskHandover> {
  const docs = await approvedArticlesFor(user.role);
  const { retriever, minConfidence } = await retrieverFor(docs);
  const decision: HelpDecision = await decide(retriever, question, { minConfidence });
  if (decision.kind === "answer") {
    const { id, title, body } = decision.doc;
    return { kind: "answer", article: { id, title, body }, confidence: Math.round(decision.confidence * 100) / 100 };
  }
  return { kind: "handover", reason: decision.reason };
}

// ─── Tickets ──────────────────────────────────────────────────

export const ticketSelect = {
  id: true,
  status: true,
  createdAt: true,
  lastMessageAt: true,
  closedAt: true,
  messages: {
    select: { id: true, author: true, bodyEnc: true, createdAt: true, article: { select: { title: true } } },
    orderBy: { createdAt: "asc" as const },
  },
} as const;

type TicketRow = {
  id: string;
  status: string;
  createdAt: Date;
  lastMessageAt: Date;
  closedAt: Date | null;
  messages: { id: string; author: string; bodyEnc: string; createdAt: Date; article: { title: string } | null }[];
};

function readBody(enc: string): string {
  try {
    return decryptField(enc);
  } catch {
    return "(This message could not be read.)";
  }
}

/**
 * A ticket as its owner sees it. Staff messages carry no name: the person deals with
 * "our team", and the admin who answered stays in the audit log.
 */
export function presentTicket(t: TicketRow) {
  return {
    id: t.id,
    status: t.status,
    createdAt: t.createdAt.toISOString(),
    lastMessageAt: t.lastMessageAt.toISOString(),
    closedAt: t.closedAt?.toISOString() ?? null,
    messages: t.messages.map((m) => ({
      id: m.id,
      from: m.author === "STAFF" ? "team" : "you",
      text: readBody(m.bodyEnc),
      shownArticle: m.article?.title ?? null,
      createdAt: m.createdAt.toISOString(),
    })),
  };
}

/**
 * Sends a question to our team, at the person's own request. `articleId`, when given,
 * is the approved article the chat had shown them, so the team sees what did not help;
 * it is only kept if it is one this person could have been shown.
 */
export async function openTicket(user: ActiveUser, message: string, articleId: string | undefined, ip: string | null) {
  const audience = audienceOf(user.role);
  let shownId: string | null = null;
  if (articleId) {
    const visible = await prisma.helpArticle.findFirst({
      where: { id: articleId, status: "APPROVED", audience: { in: audiencesFor(user.role) } },
      select: { id: true },
    });
    shownId = visible?.id ?? null;
  }
  const open = await prisma.supportTicket.count({ where: { userId: user.userId, status: { not: "CLOSED" } } });
  if (open >= MAX_OPEN_TICKETS) {
    throw new ConflictError(`You already have ${open} questions with our team. Add to one of those instead.`);
  }
  const ticket = await prisma.$transaction(async (tx) => {
    const created = await tx.supportTicket.create({
      data: {
        userId: user.userId,
        audience,
        messages: { create: { author: "USER", authorUserId: user.userId, bodyEnc: encryptField(message), articleId: shownId } },
      },
      select: ticketSelect,
    });
    await recordAuditStrict(tx, {
      actorUserId: user.userId,
      actorRole: user.role,
      action: "support.ticket.open",
      entityType: "SupportTicket",
      entityId: created.id,
      ip,
      detail: { audience, afterArticle: shownId !== null },
    });
    return created;
  });
  return presentTicket(ticket);
}

/**
 * The owner adds a message. Someone else's ticket is the same 404 as a missing one.
 * A closed ticket takes no more: the person opens a new one. The status write is
 * conditional on the ticket still being open to them.
 */
export async function replyToTicket(user: ActiveUser, ticketId: string, message: string, ip: string | null) {
  const ticket = await prisma.supportTicket.findUnique({ where: { id: ticketId }, select: { userId: true, status: true } });
  if (!ticket || ticket.userId !== user.userId) throw new ConcealedRecordError("Ticket");
  if (ticket.status === "CLOSED") throw new ConflictError("This question is closed. Ask a new one if you need more help.");
  const now = new Date();
  const updated = await prisma.$transaction(async (tx) => {
    const written = await tx.supportTicket.updateMany({
      where: { id: ticketId, userId: user.userId, status: { not: "CLOSED" } },
      data: { status: "OPEN", lastMessageAt: now },
    });
    if (written.count !== 1) return null;
    await tx.supportMessage.create({
      data: { ticketId, author: "USER", authorUserId: user.userId, bodyEnc: encryptField(message), createdAt: now },
    });
    await recordAuditStrict(tx, {
      actorUserId: user.userId,
      actorRole: user.role,
      action: "support.ticket.user_reply",
      entityType: "SupportTicket",
      entityId: ticketId,
      ip,
    });
    return tx.supportTicket.findUniqueOrThrow({ where: { id: ticketId }, select: ticketSelect });
  });
  if (!updated) throw new ConflictError("This question is closed. Ask a new one if you need more help.");
  return presentTicket(updated);
}
