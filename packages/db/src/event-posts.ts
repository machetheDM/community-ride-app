import { recordAuditStrict } from "./audit";
import type { PrismaClient } from "./generated/prisma/index";

/**
 * Records that a person approved a Facebook post for an event (docs/PLAN.md
 * 4.7, ADR 0008). The portal checks the text first (post-drafts.ts); this is
 * the write, kept here so the integration suite runs it against Postgres.
 *
 * In one transaction:
 *  - the event's row is locked FOR SHARE on the condition that it is still
 *    PUBLISHED, so a concurrent cancel waits, and an event cancelled first
 *    gets no post (AGENTS.md non-negotiable 7);
 *  - a drafted post must still be the same event's draft, of the same details;
 *  - the approval is a new EventPost row, never an edit of an old one;
 *  - the audit row is strict: no audit, no approval.
 */
export interface ApprovePostInput {
  eventId: string;
  /** The draft it started from, or null when the admin wrote it by hand. */
  modelCallId: string | null;
  text: string;
  shareUrl: string;
  detailsSha256: string;
  actor: { userId: string; role: string };
  ip: string | null;
}

export type ApprovePostResult = { ok: true; postId: string } | { ok: false; error: string };

export async function approveEventPost(db: PrismaClient, input: ApprovePostInput): Promise<ApprovePostResult> {
  return db.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "ride"."Event" WHERE id = ${input.eventId} AND status = 'PUBLISHED' FOR SHARE`;
    if (locked.length === 0) return { ok: false, error: "Only a published event gets a post" };

    if (input.modelCallId) {
      // The same conditions the portal checked, again as a condition on the write.
      const marked = await tx.modelCall.updateMany({
        where: { id: input.modelCallId, eventId: input.eventId, feature: "post.draft", outcome: "OK", inputSha256: input.detailsSha256 },
        data: { appliedAt: new Date(), appliedById: input.actor.userId },
      });
      if (marked.count === 0) return { ok: false, error: "The draft no longer matches this event; draft it again" };
    }

    const post = await tx.eventPost.create({
      data: {
        eventId: input.eventId,
        modelCallId: input.modelCallId,
        text: input.text,
        shareUrl: input.shareUrl,
        detailsSha256: input.detailsSha256,
        approvedById: input.actor.userId,
      },
      select: { id: true },
    });
    await recordAuditStrict(tx, {
      actorUserId: input.actor.userId,
      actorRole: input.actor.role,
      action: "event.post.approve",
      entityType: "Event",
      entityId: input.eventId,
      ip: input.ip,
      detail: { channel: "portal", postId: post.id, modelCallId: input.modelCallId, characters: input.text.length },
    });
    return { ok: true, postId: post.id };
  });
}
