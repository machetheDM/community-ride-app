import type { Prisma } from "@ride/db";
import { heldRefusal } from "@ride/db/reports";
import { hasAcceptedTerms } from "@ride/db/terms";
import { prisma } from "@/lib/prisma";
import { AuthorizationError, TermsRequiredError } from "@/lib/errors";

/**
 * What must be true before someone starts a job or writes to another person (ADR 0021). Checked
 * on the server on every such request, because a screen can be skipped (MS-8). The steps of a
 * running job (cancel, arrived, delivered, the code) never ask: new terms or a hold must not
 * strand anyone's goods or money (MS-6).
 */

type Db = Pick<Prisma.TransactionClient, "termsAcceptance" | "tripReport">;

export async function requireTerms(userId: string, db: Db = prisma): Promise<void> {
  if (!(await hasAcceptedTerms(db, userId))) throw new TermsRequiredError();
}

/** For a customer's new ride, order, seat, list or pharmacy order. An operator's holds and fees are `pauseRefusal`. */
export async function requireMayStart(userId: string, db: Db = prisma): Promise<void> {
  await requireTerms(userId, db);
  const held = heldRefusal(await db.tripReport.count({ where: { reportedUserId: userId, holdsOperator: true } }));
  if (held) throw new AuthorizationError(held);
}
