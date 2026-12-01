import { afterAll, describe, expect, it } from "@jest/globals";
import { approveEventPost } from "@ride/db/event-posts";
import { createEvent, createUser, prisma } from "./helpers";

/**
 * Approving a Facebook post (docs/PLAN.md 4.7, ADR 0008): the write and its
 * conditions, against Postgres. The text checks are unit-tested
 * (unit/post-drafts.test.ts); here, which approvals the database takes.
 */

afterAll(async () => {
  await prisma.$disconnect();
});

const HASH = "a".repeat(64);

async function draftFor(eventId: string, requestedById: string, overrides: Partial<{ outcome: "OK" | "INVALID"; inputSha256: string; feature: string }> = {}) {
  return prisma.modelCall.create({
    data: {
      feature: overrides.feature ?? "post.draft",
      model: "gemini-test",
      promptVersion: "post-draft-v1",
      latencyMs: 500,
      outcome: overrides.outcome ?? "OK",
      eventId,
      inputSha256: overrides.inputSha256 ?? HASH,
      proposal: { text: "Test Event, drafted." },
      requestedById,
    },
  });
}

function approval(eventId: string, actorId: string, modelCallId: string | null, text = "Test Event, approved.\n\nhttps://events.example.test/e/x?src=fb") {
  return {
    eventId,
    modelCallId,
    text,
    shareUrl: "https://events.example.test/e/x?src=fb",
    detailsSha256: HASH,
    actor: { userId: actorId, role: "ADMIN" },
    ip: "127.0.0.1",
  };
}

describe("approving a post", () => {
  it("stores exactly the approved text with its draft, marks the draft used, and audits it", async () => {
    const event = await createEvent();
    const admin = await createUser("ADMIN");
    const draft = await draftFor(event.id, admin.userId);

    const result = await approveEventPost(prisma, approval(event.id, admin.userId, draft.id));

    expect(result.ok).toBe(true);
    const post = await prisma.eventPost.findUniqueOrThrow({ where: { id: result.ok ? result.postId : "" } });
    expect(post).toMatchObject({ eventId: event.id, modelCallId: draft.id, approvedById: admin.userId, detailsSha256: HASH });
    expect(post.text).toBe("Test Event, approved.\n\nhttps://events.example.test/e/x?src=fb");
    const call = await prisma.modelCall.findUniqueOrThrow({ where: { id: draft.id } });
    expect(call.appliedById).toBe(admin.userId);
    expect(call.proposal).toEqual({ text: "Test Event, drafted." });
    const audit = await prisma.auditLog.findFirst({ where: { action: "event.post.approve", entityId: event.id } });
    expect(audit?.detail).toMatchObject({ postId: post.id, modelCallId: draft.id });
  });

  it("takes a post written by hand, with no draft", async () => {
    const event = await createEvent();
    const admin = await createUser("ADMIN");
    const result = await approveEventPost(prisma, approval(event.id, admin.userId, null));
    expect(result.ok).toBe(true);
  });

  it("keeps every approval: a second one is a new row, and the first is unchanged", async () => {
    const event = await createEvent();
    const admin = await createUser("ADMIN");
    await approveEventPost(prisma, approval(event.id, admin.userId, null, "First."));
    await approveEventPost(prisma, approval(event.id, admin.userId, null, "Second."));
    const posts = await prisma.eventPost.findMany({ where: { eventId: event.id }, orderBy: { approvedAt: "asc" } });
    expect(posts.map((p) => p.text)).toEqual(["First.", "Second."]);
  });

  it.each(["DRAFT", "CANCELLED"] as const)("refuses a %s event, and writes nothing", async (status) => {
    const event = await createEvent({ status });
    const admin = await createUser("ADMIN");
    const result = await approveEventPost(prisma, approval(event.id, admin.userId, null));
    expect(result).toEqual({ ok: false, error: "Only a published event gets a post" });
    expect(await prisma.eventPost.count({ where: { eventId: event.id } })).toBe(0);
  });

  it("refuses a draft of other details, another event's draft, a discarded answer or a poster reading", async () => {
    const event = await createEvent();
    const other = await createEvent();
    const admin = await createUser("ADMIN");
    const drafts = [
      await draftFor(event.id, admin.userId, { inputSha256: "b".repeat(64) }),
      await draftFor(other.id, admin.userId),
      await draftFor(event.id, admin.userId, { outcome: "INVALID" }),
      await draftFor(event.id, admin.userId, { feature: "poster.read" }),
    ];
    for (const draft of drafts) {
      const result = await approveEventPost(prisma, approval(event.id, admin.userId, draft.id));
      expect(result).toEqual({ ok: false, error: "The draft no longer matches this event; draft it again" });
    }
    expect(await prisma.eventPost.count({ where: { eventId: event.id } })).toBe(0);
    expect(await prisma.auditLog.count({ where: { action: "event.post.approve", entityId: event.id } })).toBe(0);
  });

  it("makes a cancel that races an approval wait for it, so the two never interleave", async () => {
    const event = await createEvent();
    const admin = await createUser("ADMIN");
    const [approved, cancelled] = await Promise.all([
      approveEventPost(prisma, approval(event.id, admin.userId, null)),
      prisma.event.updateMany({ where: { id: event.id, status: "PUBLISHED" }, data: { status: "CANCELLED" } }),
    ]);
    expect(cancelled.count).toBe(1);
    const posts = await prisma.eventPost.count({ where: { eventId: event.id } });
    // Either the approval committed before the cancel, or it saw the event cancelled and wrote nothing.
    expect(posts).toBe(approved.ok ? 1 : 0);
  });
});
