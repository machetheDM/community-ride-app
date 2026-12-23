import { NextRequest } from "next/server";
import { recordAuditStrict } from "@ride/db";
import { encryptField } from "@ride/db/crypto";
import { readSealed } from "@ride/db/errand-ops";
import { pharmacyStatusLine, type ErrandStatusName } from "@ride/db/errands";
import { prisma } from "@/lib/prisma";
import { auditRefusals, requireViewer } from "@/lib/actor";
import { parseBody } from "@/lib/validate";
import { ok, created } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import { ConcealedRecordError, ConflictError } from "@/lib/errors";
import { errandMessageSchema } from "@/lib/errands";
import { PHARMACY_BLOCKED, mayContact } from "@/lib/blocks";
import { requireTerms } from "@/lib/start-job";

/**
 * A pharmacy order's conversation (R10, ADR 0017, threat model ER-6). Every message goes
 * to the pharmacist as written, encrypted (POPIA s26); no model reads or answers it. The
 * app's own line is fixed text about the order's status, never advice.
 */
async function ownPharmacyErrand(userId: string, id: string) {
  const errand = await prisma.errand.findFirst({ where: { id, kind: "PHARMACY", customerId: userId }, select: { status: true, balanceConfirmedAt: true, payeeUserId: true } });
  if (!errand) throw new ConcealedRecordError("Errand");
  return errand;
}

export const GET = withErrorHandler(async (req: NextRequest, ctx) => {
  const viewer = await requireViewer(req);
  const { id } = await ctx.params;
  const errand = await ownPharmacyErrand(viewer.userId, id);
  const rows = await prisma.errandMessage.findMany({ where: { errandId: id }, orderBy: { createdAt: "asc" }, select: { id: true, author: true, bodyEnc: true, createdAt: true } });
  return ok({
    // Closed when the customer has blocked the pharmacy (ADR 0021). What was said stays readable.
    closed: !(await mayContact(viewer.userId, errand.payeeUserId)),
    statusLine: pharmacyStatusLine(errand.status as ErrandStatusName, errand.balanceConfirmedAt !== null),
    messages: rows.map((m) => ({ id: m.id, author: m.author, body: readSealed(m.bodyEnc), createdAt: m.createdAt })),
  });
});

export const POST = withErrorHandler(async (req: NextRequest, ctx) => {
  const viewer = await requireViewer(req);
  const { id } = await ctx.params;
  const { message } = await parseBody(req, errandMessageSchema);
  await requireTerms(viewer.userId);
  await auditRefusals(viewer, { action: "errand.message.customer", entityType: "Errand", entityId: id }, async () => {
    const errand = await ownPharmacyErrand(viewer.userId, id);
    if (["DELIVERED", "CANCELLED", "DECLINED"].includes(errand.status)) throw new ConflictError("This order is closed; contact support");
    if (!(await mayContact(viewer.userId, errand.payeeUserId))) throw new ConflictError(PHARMACY_BLOCKED);
    await prisma.$transaction(async (tx) => {
      await tx.errandMessage.create({ data: { errandId: id, author: "CUSTOMER", authorUserId: viewer.userId, bodyEnc: encryptField(message) } });
      // That a message was sent, never what it says (ER-5).
      await recordAuditStrict(tx, { actorUserId: viewer.userId, actorRole: viewer.role, action: "errand.message.customer", entityType: "Errand", entityId: id });
    });
  });
  return created({ sent: true, to: "pharmacist" });
});
