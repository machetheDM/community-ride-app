"use server";

import { revalidatePath } from "next/cache";
import { recordAuditStrict, type Prisma } from "@ride/db";
import { approveEventPost } from "@ride/db/event-posts";
import { draftPost, postConfig, VertexGemini } from "@ride/poster-reader";
import { prisma } from "./prisma";
import { sessionFor } from "./session";
import { requestIp } from "./audit";
import {
  detailsHash,
  draftApprovalRefusal,
  draftRefusal,
  eventPageUrl,
  facebookLink,
  parseApproval,
  postInputFor,
  publicBase,
} from "./post-drafts";
import { countDraftsToday } from "./post-draft-counts";

/**
 * The admin's Facebook post actions (docs/PLAN.md 4.7, ADR 0008). Public
 * endpoints, like every Server Action: each checks the admin session, the
 * event's state and the switch itself, whatever the page showed. Nothing here
 * posts to Facebook: the approved text is shown for the admin to copy.
 */

type Result = { ok: true } | { error: string };

async function publishedEvent(eventId: unknown) {
  if (typeof eventId !== "string" || !eventId || eventId.length > 64) return null;
  const event = await prisma.event.findUnique({
    where: { id: eventId },
    select: {
      id: true,
      slug: true,
      status: true,
      title: true,
      startsAt: true,
      endsAt: true,
      ticketInfo: true,
      description: true,
      venue: { select: { name: true } },
    },
  });
  if (!event) return null;
  const input = postInputFor(
    {
      title: event.title,
      startsAt: event.startsAt,
      endsAt: event.endsAt,
      venueName: event.venue.name,
      ticketInfo: event.ticketInfo,
      description: event.description,
    },
    eventPageUrl(publicBase(), event.slug)
  );
  return { event, input };
}

export async function draftEventPost(eventId: unknown): Promise<Result> {
  const session = await sessionFor("admin");
  if (!session) return { error: "Not authenticated" };
  const found = await publishedEvent(eventId);
  if (!found) return { error: "Event not found" };
  const { event, input } = found;

  const config = postConfig();
  const refusal = draftRefusal(config, event, await countDraftsToday(event.id));
  if (refusal || !config.enabled) return { error: refusal ?? "Post drafting is switched off" };

  const drafted = await draftPost({ model: new VertexGemini(config), event: input, price: config.price });
  const result = drafted.result;

  const ip = await requestIp();
  await prisma.$transaction(async (tx) => {
    const call = await tx.modelCall.create({
      data: {
        ...drafted.call,
        eventId: event.id,
        inputSha256: detailsHash(input),
        proposal: result?.ok && result.text !== null ? ({ text: result.text } as Prisma.InputJsonObject) : undefined,
        setAside: result?.ok ? (result.setAside.map((s) => ({ field: "text", ...s })) as unknown as Prisma.InputJsonArray) : undefined,
        problem: drafted.error,
        requestedById: session.userId,
      },
    });
    await recordAuditStrict(tx, {
      actorUserId: session.userId,
      actorRole: session.role,
      action: "event.post_draft",
      entityType: "Event",
      entityId: event.id,
      ip,
      detail: { channel: "portal", modelCallId: call.id, outcome: drafted.call.outcome, setAside: result?.ok ? result.setAside.length : null },
    });
  });
  revalidatePath(`/dashboard/events/${event.id}`);
  return drafted.error ? { error: drafted.error } : { ok: true };
}

/**
 * Approves the text the admin left in the box, drafted or typed. The text is
 * checked as a draft is; a draft must be this event's, of its current details.
 */
export async function approveEventPostText(eventId: unknown, modelCallId: unknown, text: unknown): Promise<Result> {
  const session = await sessionFor("admin");
  if (!session) return { error: "Not authenticated" };
  const found = await publishedEvent(eventId);
  if (!found) return { error: "Event not found" };
  const { event, input } = found;
  if (event.status !== "PUBLISHED") return { error: "Only a published event gets a post" };

  const details = detailsHash(input);
  let draftId: string | null = null;
  if (modelCallId !== null && modelCallId !== undefined && modelCallId !== "") {
    if (typeof modelCallId !== "string" || modelCallId.length > 64) return { error: "Draft not found" };
    const call = await prisma.modelCall.findUnique({
      where: { id: modelCallId },
      select: { feature: true, outcome: true, eventId: true, inputSha256: true },
    });
    const refusal = draftApprovalRefusal(call, event.id, details);
    if (refusal) return { error: refusal };
    draftId = modelCallId;
  }

  const parsed = parseApproval(text, input);
  if (!parsed.ok) return { error: parsed.error };

  const approved = await approveEventPost(prisma, {
    eventId: event.id,
    modelCallId: draftId,
    text: parsed.text,
    shareUrl: facebookLink(input.pageUrl),
    detailsSha256: details,
    actor: { userId: session.userId, role: session.role },
    ip: await requestIp(),
  });
  if (!approved.ok) return { error: approved.error };
  revalidatePath(`/dashboard/events/${event.id}`);
  return { ok: true };
}
