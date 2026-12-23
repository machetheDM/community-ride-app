import { NextRequest } from "next/server";
import { TERMS_DRAFT, TERMS_VERSION, acceptTerms, hasAcceptedAnyTerms, hasAcceptedTerms } from "@ride/db/terms";
import { requireActiveUser } from "@/lib/auth";
import { ConflictError } from "@/lib/errors";
import { withErrorHandler } from "@/lib/handler";
import { prisma } from "@/lib/prisma";
import { ok } from "@/lib/response";
import { parseBody, termsAcceptSchema } from "@/lib/validate";

/**
 * The terms of use as they stand for the caller (ADR 0021). `before` is true when they accepted
 * an earlier version: only then may the app offer "Later", so a running job can be finished.
 */
async function standing(userId: string) {
  const accepted = await hasAcceptedTerms(prisma, userId);
  return { version: TERMS_VERSION, draft: TERMS_DRAFT, accepted, before: accepted || (await hasAcceptedAnyTerms(prisma, userId)) };
}

export const GET = withErrorHandler(async (req: NextRequest) => {
  const user = await requireActiveUser(req);
  return ok(await standing(user.userId));
});

export const POST = withErrorHandler(async (req: NextRequest) => {
  const user = await requireActiveUser(req);
  const { version, app } = await parseBody(req, termsAcceptSchema);
  const done = await acceptTerms(prisma, user, version, app);
  if (!done.ok) throw new ConflictError(done.error);
  return ok(await standing(user.userId));
});
