import { errandAlert, type ErrandEvent } from "@ride/db/errand-alerts";
import { logger } from "@/lib/logger";
import { sendPushToMany, sendPushToUser } from "@/lib/notifications";
import { prisma } from "@/lib/prisma";

/** Tells whoever an errand's next step waits on. After the commit; never fails the step (ER-14). */
export function alertErrand(errandId: string, event: ErrandEvent): Promise<void> {
  return errandAlert(prisma, { toUser: sendPushToUser, toMany: sendPushToMany }, errandId, event, (error) =>
    logger.warn("[errands] alert failed", { errandId, event, error })
  );
}
