import { NextRequest } from "next/server";
import { savePayeeAccount } from "@ride/db/errand-ops";
import { prisma } from "@/lib/prisma";
import { requireViewer } from "@/lib/actor";
import { parseBody } from "@/lib/validate";
import { ok } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import { ValidationError } from "@/lib/errors";
import { isApprovedShopper, payeeAccountSchema } from "@/lib/errands";

/**
 * A rider's shopper standing and their own bank account, where customers pay deposits
 * (ADR 0017). The account is never sent back whole: only its last four digits (ER-1).
 */
export const GET = withErrorHandler(async (req: NextRequest) => {
  const viewer = await requireViewer(req, "ERRAND_AGENT");
  const account = await prisma.payeeAccount.findUnique({ where: { userId: viewer.userId }, select: { last4: true, updatedAt: true } });
  return ok({ isShopper: await isApprovedShopper(prisma, viewer), account });
});

export const PUT = withErrorHandler(async (req: NextRequest) => {
  const viewer = await requireViewer(req, "ERRAND_AGENT");
  const details = await parseBody(req, payeeAccountSchema);
  const saved = await savePayeeAccount(prisma, viewer, details);
  if (!saved.ok) throw new ValidationError(saved.error);
  const account = await prisma.payeeAccount.findUnique({ where: { userId: viewer.userId }, select: { last4: true, updatedAt: true } });
  return ok({ isShopper: await isApprovedShopper(prisma, viewer), account });
});
