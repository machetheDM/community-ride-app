import { NextRequest } from "next/server";
import { Prisma, recordAuditStrict } from "@ride/db";
import { goodsPaidCents, itemKey, limitRefusal, rands, toCents } from "@ride/db/errands";
import { prisma } from "@/lib/prisma";
import { auditRefusals, requireViewer } from "@/lib/actor";
import { parseBody } from "@/lib/validate";
import { ok } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import { ConcealedRecordError, ConflictError, ValidationError } from "@/lib/errors";
import { errandItemActionSchema, errandView, isApprovedShopper } from "@/lib/errands";

/**
 * A line of a list, live while the shopper shops (R9):
 * - the shopper ticks it FOUND with what the till charged, marks it NOT_FOUND, or ASKs about
 *   a substitute; only after the deposit is confirmed (ER-2);
 * - the customer ANSWERs a question, which puts the line back to the shopper.
 *
 * A price that takes the goods past the limit is refused (ER-4). Every FOUND price is kept
 * as a `ShopperPrice`, the record the next estimate reads; it is never listed.
 */
export const PATCH = withErrorHandler(async (req: NextRequest, ctx) => {
  const viewer = await requireViewer(req);
  const { id, itemId } = await ctx.params;
  const body = await parseBody(req, errandItemActionSchema);

  await auditRefusals(viewer, { action: `errand.item.${body.action.toLowerCase()}`, entityType: "Errand", entityId: id }, () =>
    prisma.$transaction(async (tx) => {
      const errand = await tx.errand.findUnique({
        where: { id },
        select: { kind: true, status: true, customerId: true, payeeUserId: true, orderLimit: true },
      });
      const item = await tx.errandItem.findFirst({
        where: { id: itemId, errandId: id },
        select: { id: true, storeId: true, name: true, quantity: true, status: true },
      });
      if (!errand || !item || errand.kind !== "SHOPPER") throw new ConcealedRecordError("Errand");

      if (body.action === "ANSWER") {
        if (errand.customerId !== viewer.userId) throw new ConcealedRecordError("Errand");
        const moved = await tx.errandItem.updateMany({
          where: { id: itemId, status: "ASKED" },
          data: { status: "PENDING", answer: body.answer },
        });
        if (moved.count !== 1) throw new ConflictError("There is no question on this item");
      } else {
        const isShopper = errand.payeeUserId === viewer.userId && (await isApprovedShopper(tx, viewer));
        if (!isShopper) throw new ConcealedRecordError("Errand");
        if (errand.status !== "DEPOSIT_CONFIRMED") throw new ConflictError("Shop only after you have confirmed the deposit");

        if (body.action === "FOUND") {
          const others = await tx.errandItem.findMany({ where: { errandId: id, NOT: { id: itemId } }, select: { storeId: true, status: true, pricePaid: true } });
          const price = Math.round(body.pricePaid * 100);
          const over = limitRefusal(goodsPaidCents(others) + price, { orderLimitCents: toCents(errand.orderLimit) });
          if (over) throw new ValidationError(`${over}. Ask the customer which item to leave out.`);
          const moved = await tx.errandItem.updateMany({
            where: { id: itemId, status: "PENDING" },
            data: { status: "FOUND", pricePaid: rands(price), decidedAt: new Date() },
          });
          if (moved.count !== 1) throw new ConflictError("This item is already decided, or waits for the customer's answer");
          await tx.shopperPrice.create({
            data: {
              storeId: item.storeId,
              itemKey: itemKey(item.name),
              unitPrice: new Prisma.Decimal(price).div(100).div(item.quantity).toDecimalPlaces(2),
              errandItemId: item.id,
            },
          });
        } else if (body.action === "NOT_FOUND") {
          const moved = await tx.errandItem.updateMany({ where: { id: itemId, status: "PENDING" }, data: { status: "NOT_FOUND", decidedAt: new Date() } });
          if (moved.count !== 1) throw new ConflictError("This item is already decided, or waits for the customer's answer");
        } else {
          const moved = await tx.errandItem.updateMany({ where: { id: itemId, status: "PENDING" }, data: { status: "ASKED", question: body.question, answer: null } });
          if (moved.count !== 1) throw new ConflictError("This item is already decided, or waits for the customer's answer");
        }
      }
      await recordAuditStrict(tx, {
        actorUserId: viewer.userId,
        actorRole: viewer.role,
        action: `errand.item.${body.action.toLowerCase()}`,
        entityType: "ErrandItem",
        entityId: itemId,
        detail: { errandId: id, ...(body.action === "FOUND" ? { pricePaid: body.pricePaid.toFixed(2) } : {}) },
      });
    })
  );
  return ok(await errandView(prisma, viewer, id));
});
