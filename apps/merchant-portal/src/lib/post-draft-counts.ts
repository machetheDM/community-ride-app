import { prisma } from "./prisma";

/** How many posts were drafted for an event in the last 24 hours (the per-event cap in post-drafts.ts). */
export function countDraftsToday(eventId: string): Promise<number> {
  return prisma.modelCall.count({
    where: { eventId, feature: "post.draft", createdAt: { gte: new Date(Date.now() - 86_400_000) } },
  });
}
