"use server";

import { revalidatePath } from "next/cache";
import { recordAuditStrict } from "@ride/db";
import { encryptField } from "@ride/db/crypto";
import { prisma } from "./prisma";
import { sessionFor } from "./session";
import { requestIp } from "./audit";
import type { FormState } from "./event-actions";
import { parseApproveForm, parseArticleForm, parseCloseForm, parseReplyForm } from "./help-forms";

/**
 * The admin's actions on help articles and support tickets (ADR 0013). Each re-checks
 * the admin session, writes conditionally on the state the admin saw, and records the
 * audit row in the same transaction.
 *
 * An article the apps may show is APPROVED, and an approval covers one version: any
 * edit puts it back to DRAFT with the next version number, so the chat never shows
 * words a person did not approve.
 */

const HELP = "/dashboard/help";
const SUPPORT = "/dashboard/support";

export async function saveArticle(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await sessionFor("admin");
  if (!session) return { error: "Not authenticated" };
  const parsed = parseArticleForm(Object.fromEntries(formData));
  if (!parsed.ok) return { errors: parsed.errors };
  const { articleId, version, title, slug, body, examples, audience } = parsed.value;
  const ip = await requestIp();

  const clash = await prisma.helpArticle.findUnique({ where: { slug }, select: { id: true } });
  if (clash && clash.id !== articleId) return { errors: { slug: "Another article already uses this short name" } };

  const result = await prisma.$transaction(async (tx) => {
    if (!articleId) {
      const created = await tx.helpArticle.create({
        data: { slug, title, body, examples, audience, createdById: session.userId, updatedById: session.userId },
        select: { id: true },
      });
      await recordAuditStrict(tx, {
        actorUserId: session.userId,
        actorRole: session.role,
        action: "help.article.create",
        entityType: "HelpArticle",
        entityId: created.id,
        ip,
        detail: { channel: "portal", slug, audience },
      });
      return created.id;
    }
    const written = await tx.helpArticle.updateMany({
      where: { id: articleId, version: version as number },
      data: {
        slug,
        title,
        body,
        examples,
        audience,
        status: "DRAFT",
        version: { increment: 1 },
        approvedById: null,
        approvedAt: null,
        updatedById: session.userId,
      },
    });
    if (written.count !== 1) return null;
    await recordAuditStrict(tx, {
      actorUserId: session.userId,
      actorRole: session.role,
      action: "help.article.edit",
      entityType: "HelpArticle",
      entityId: articleId,
      ip,
      detail: { channel: "portal", slug, audience, fromVersion: version as number },
    });
    return articleId;
  });
  if (!result) return { error: "Someone changed this article since you opened it. Reload and edit again." };
  revalidatePath(HELP);
  return { ok: true, id: result };
}

/**
 * Approves the version the admin read (the chat may then show it, word for word), or
 * takes an approved article back to draft (the chat stops showing it at once).
 */
export async function setArticleApproval(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await sessionFor("admin");
  if (!session) return { error: "Not authenticated" };
  const parsed = parseApproveForm(Object.fromEntries(formData));
  if (!parsed.ok) return { errors: parsed.errors };
  const { articleId, version, approve } = parsed.value;
  const ip = await requestIp();

  const done = await prisma.$transaction(async (tx) => {
    const written = await tx.helpArticle.updateMany({
      where: { id: articleId, version, status: approve ? "DRAFT" : "APPROVED" },
      data: approve
        ? { status: "APPROVED", approvedById: session.userId, approvedAt: new Date() }
        : { status: "DRAFT", approvedById: null, approvedAt: null },
    });
    if (written.count !== 1) return false;
    await recordAuditStrict(tx, {
      actorUserId: session.userId,
      actorRole: session.role,
      action: approve ? "help.article.approve" : "help.article.withdraw",
      entityType: "HelpArticle",
      entityId: articleId,
      ip,
      detail: { channel: "portal", version },
    });
    return true;
  });
  if (!done) return { error: "This article changed since you read it. Reload, read it again, then approve." };
  revalidatePath(HELP);
  return { ok: true, id: articleId };
}

/** Our team answers a question. The person sees it in the app under "From our team". */
export async function replyToTicket(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await sessionFor("admin");
  if (!session) return { error: "Not authenticated" };
  const parsed = parseReplyForm(Object.fromEntries(formData));
  if (!parsed.ok) return { errors: parsed.errors };
  const { ticketId, message, close } = parsed.value;
  const ip = await requestIp();
  const now = new Date();

  const done = await prisma.$transaction(async (tx) => {
    const written = await tx.supportTicket.updateMany({
      where: { id: ticketId, status: { not: "CLOSED" } },
      data: close
        ? { status: "CLOSED", lastMessageAt: now, closedById: session.userId, closedAt: now }
        : { status: "ANSWERED", lastMessageAt: now },
    });
    if (written.count !== 1) return false;
    await tx.supportMessage.create({
      data: { ticketId, author: "STAFF", authorUserId: session.userId, bodyEnc: encryptField(message), createdAt: now },
    });
    await recordAuditStrict(tx, {
      actorUserId: session.userId,
      actorRole: session.role,
      action: "support.reply",
      entityType: "SupportTicket",
      entityId: ticketId,
      ip,
      detail: { channel: "portal", closed: close },
    });
    return true;
  });
  if (!done) return { error: "This question is closed." };
  revalidatePath(SUPPORT);
  return { ok: true, id: ticketId };
}

export async function closeTicket(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await sessionFor("admin");
  if (!session) return { error: "Not authenticated" };
  const parsed = parseCloseForm(Object.fromEntries(formData));
  if (!parsed.ok) return { errors: parsed.errors };
  const { ticketId } = parsed.value;
  const ip = await requestIp();
  const now = new Date();
  const done = await prisma.$transaction(async (tx) => {
    const written = await tx.supportTicket.updateMany({
      where: { id: ticketId, status: { not: "CLOSED" } },
      data: { status: "CLOSED", closedById: session.userId, closedAt: now },
    });
    if (written.count !== 1) return false;
    await recordAuditStrict(tx, {
      actorUserId: session.userId,
      actorRole: session.role,
      action: "support.close",
      entityType: "SupportTicket",
      entityId: ticketId,
      ip,
      detail: { channel: "portal" },
    });
    return true;
  });
  if (!done) return { error: "This question is already closed." };
  revalidatePath(SUPPORT);
  return { ok: true, id: ticketId };
}
