import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import type { Viewer } from "@/lib/policy";

/**
 * Keeps the record of when a driver or scooter rider is online (migration `9u_online_periods`).
 *
 * Called when they switch, when they report a position and when they ask for work: the last two
 * show the app is still open, since the switch stays on after someone closes it. The database reads
 * the switch itself. Never throws: a missing minute of history must not stop anyone from working.
 * Google's app reviewers are not our drivers and are left out (ADR 0022).
 */
export async function noteOnline(viewer: Pick<Viewer, "userId" | "review">): Promise<void> {
  if (viewer.review) return;
  try {
    await prisma.$executeRaw`SELECT ride.note_online(${viewer.userId})`;
  } catch (error) {
    logger.error("Could not record an online period", { error: error instanceof Error ? error.message : String(error) });
  }
}
