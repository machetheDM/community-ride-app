import { NextRequest } from "next/server";
import { recordAuditStrict } from "@ride/db";
import { prisma } from "@/lib/prisma";
import { requireMayStart } from "@/lib/start-job";
import { auditRefusals, requireRealAccount, requireViewer } from "@/lib/actor";
import { parseBody } from "@/lib/validate";
import { ok, created } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import { errandCreateSchema, errandSelect, isApprovedShopper, presentErrand, storeNamesFor } from "@/lib/errands";
import { createErrand } from "@/lib/errand-create";
import { alertErrand } from "@/lib/errand-alerts";

/**
 * The caller's errands: a customer's own, or a shopper's accepted ones (ADR 0017). A
 * pharmacy errand is never in a shopper's list; the pharmacy reads its own in the portal.
 */
export const GET = withErrorHandler(async (req: NextRequest) => {
  const viewer = await requireViewer(req);
  const shopper = await isApprovedShopper(prisma, viewer);
  const where = shopper ? { kind: "SHOPPER" as const, payeeUserId: viewer.userId } : { customerId: viewer.userId };
  const errands = await prisma.errand.findMany({ where, select: errandSelect, orderBy: { createdAt: "desc" }, take: 30 });
  const names = await storeNamesFor(prisma, errands);
  return ok(errands.map((e) => presentErrand(e, shopper ? "SHOPPER" : "CUSTOMER", names)));
});

/**
 * Sends a shopper list or a pharmacy order. The server prices everything: the client sends
 * lines and an address, never a fee, an estimate or a deposit.
 */
export const POST = withErrorHandler(async (req: NextRequest) => {
  const viewer = await requireViewer(req, "CUSTOMER");
  const body = await parseBody(req, errandCreateSchema);
  requireRealAccount(viewer);
  await requireMayStart(viewer.userId);
  const made = await auditRefusals(viewer, { action: "errand.create", entityType: "Errand", entityId: null, detail: { kind: body.kind } }, () =>
    prisma.$transaction(async (tx) => {
      const errand = await createErrand(tx, viewer.userId, body);
      // The kind and size only: a pharmacy order's contents never reach the audit log (ER-5).
      await recordAuditStrict(tx, {
        actorUserId: viewer.userId,
        actorRole: viewer.role,
        action: "errand.create",
        entityType: "Errand",
        entityId: errand.id,
        detail: { kind: body.kind, ...(body.kind === "SHOPPER" ? { lines: body.items.length } : {}) },
      });
      return tx.errand.findUniqueOrThrow({ where: { id: errand.id }, select: errandSelect });
    })
  );
  await alertErrand(made.id, "SENT");
  return created(presentErrand(made, "CUSTOMER", await storeNamesFor(prisma, [made])));
});
