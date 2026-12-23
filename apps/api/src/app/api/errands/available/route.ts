import { NextRequest } from "next/server";
import { blockedWith } from "@ride/db/blocks";
import { prisma } from "@/lib/prisma";
import { requireViewer } from "@/lib/actor";
import { ok } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import { AuthorizationError } from "@/lib/errors";
import { errandSelect, isApprovedShopper, presentErrand, storeNamesFor } from "@/lib/errands";

/** Shopper lists waiting for a shopper, for approved shoppers only. No addresses. */
export const GET = withErrorHandler(async (req: NextRequest) => {
  const viewer = await requireViewer(req, "ERRAND_AGENT");
  if (!(await isApprovedShopper(prisma, viewer))) throw new AuthorizationError("Only approved shoppers see shopping lists");
  const errands = await prisma.errand.findMany({
    where: { kind: "SHOPPER", status: "REQUESTED", payeeUserId: null, customerId: { notIn: await blockedWith(prisma, viewer.userId) } },
    select: errandSelect,
    orderBy: { createdAt: "asc" },
    take: 20,
  });
  const names = await storeNamesFor(prisma, errands);
  return ok(errands.map((e) => presentErrand(e, "SHOPPER", names)));
});
