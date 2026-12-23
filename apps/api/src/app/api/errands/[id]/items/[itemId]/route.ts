import { NextRequest } from "next/server";
import { Prisma, recordAuditStrict } from "@ride/db";
import { goodsPaidCents, itemKey, limitRefusal, listDepositCents, rands, toCents } from "@ride/db/errands";
import { isBlockedPair } from "@ride/db/blocks";
import { prisma } from "@/lib/prisma";
import { auditRefusals, requireViewer } from "@/lib/actor";
import { parseBody } from "@/lib/validate";
import { ok } from "@/lib/response";
import { withErrorHandler } from "@/lib/handler";
import { ConcealedRecordError, ConflictError, ValidationError } from "@/lib/errors";
import { alertErrand } from "@/lib/errand-alerts";
import { QUESTIONS_CLOSED, errandItemActionSchema, errandView, isApprovedShopper } from "@/lib/errands";
import { requireTerms } from "@/lib/start-job";

/**
 * A line of a list, live while the shopper shops (R9):
 * - the shopper ticks it FOUND with what the till charged, marks it NOT_FOUND, or ASKs about
 *   a substitute; only after the deposit is confirmed (ER-2);
 * - before the deposit, the shopper PRICEs a line nobody has recorded a price for. The last one
 *   works the deposit out: it is never R0, and never on part of a list (Proposed, ADR 0017);
 * - the customer ANSWERs a question, which puts the line back to the shopper.
 *
 * A price that takes the goods past the limit is refused (ER-4). Every FOUND price is kept
 * as a `ShopperPrice`, the record the next estimate reads; it is never listed.
 */
export const PATCH = withErrorHandler(async (req: NextRequest, ctx) => {
  const viewer = await requireViewer(req);
  const { id, itemId } = await ctx.params;
  const body = await parseBody(req, errandItemActionSchema);
  // Words only: ticking an item never waits on the terms (MS-6).
  if (body.action === "ASK" || body.action === "ANSWER") await requireTerms(viewer.userId);

  let depositReady = false;
  let overLimit = false;
  const run = () => auditRefusals(viewer, { action: `errand.item.${body.action.toLowerCase()}`, entityType: "Errand", entityId: id }, () =>
    prisma.$transaction(async (tx) => {
      // Two lines priced at the same moment must each see the other, or neither would work the
      // deposit out; two ticked at once must not pass the limit together.
      await tx.$queryRaw`SELECT id FROM "ride"."Errand" WHERE id = ${id} FOR UPDATE`;
      const errand = await tx.errand.findUnique({
        where: { id },
        select: { kind: true, status: true, customerId: true, payeeUserId: true, orderLimit: true, depositDue: true, depositPercent: true },
      });
      const item = await tx.errandItem.findFirst({
        where: { id: itemId, errandId: id },
        select: { id: true, storeId: true, name: true, quantity: true, status: true, estimate: true },
      });
      if (!errand || !item || errand.kind !== "SHOPPER") throw new ConcealedRecordError("Errand");
      const closed = (body.action === "ASK" || body.action === "ANSWER") && (await isBlockedPair(tx, errand.customerId, errand.payeeUserId));

      if (body.action === "ANSWER") {
        if (errand.customerId !== viewer.userId) throw new ConcealedRecordError("Errand");
        if (closed) throw new ConflictError("Questions are closed on this list");
        const moved = await tx.errandItem.updateMany({
          where: { id: itemId, status: "ASKED" },
          data: { status: "PENDING", answer: body.answer },
        });
        if (moved.count !== 1) throw new ConflictError("There is no question on this item");
      } else {
        const isShopper = errand.payeeUserId === viewer.userId && (await isApprovedShopper(tx, viewer));
        if (!isShopper) throw new ConcealedRecordError("Errand");
        if (body.action === "PRICE") {
          if (errand.status !== "ACCEPTED" || errand.depositDue !== null || item.estimate !== null) {
            throw new ConflictError("This item already has a price, or the deposit is set");
          }
          await tx.errandItem.update({ where: { id: itemId }, data: { estimate: rands(Math.round(body.price * 100)) } });
          const lines = (await tx.errandItem.findMany({ where: { errandId: id }, select: { estimate: true } })).map((l) => ({
            estimateCents: l.estimate === null ? null : toCents(l.estimate),
          }));
          const goods = lines.reduce((sum, l) => sum + (l.estimateCents ?? 0), 0);
          const over = limitRefusal(goods, { orderLimitCents: toCents(errand.orderLimit) });
          if (over) {
            overLimit = true;
            throw new ValidationError(`${over}. We have asked the customer to send a smaller list.`);
          }
          const deposit = listDepositCents(lines, errand.depositPercent);
          await tx.errand.update({
            where: { id },
            data: { goodsEstimate: rands(goods), ...(deposit === null ? {} : { depositDue: rands(deposit), agentPricedAt: new Date() }) },
          });
          depositReady = deposit !== null;
        } else if (errand.status !== "DEPOSIT_CONFIRMED") throw new ConflictError("Shop only after you have confirmed the deposit");

        if (body.action === "PRICE") {
          // Done above.
        } else if (body.action === "FOUND") {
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
          if (closed) throw new ConflictError(QUESTIONS_CLOSED);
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
        detail: { errandId: id, ...(body.action === "FOUND" ? { pricePaid: body.pricePaid.toFixed(2) } : body.action === "PRICE" ? { price: body.price.toFixed(2) } : {}) },
      });
    })
  );
  try {
    await run();
  } catch (error) {
    // The list cannot go on as it is, and only the customer can change it.
    if (overLimit) await alertErrand(id, "OVER_LIMIT");
    throw error;
  }
  if (depositReady) await alertErrand(id, "PRICED");
  if (body.action === "ASK") await alertErrand(id, "QUESTION");
  if (body.action === "ANSWER") await alertErrand(id, "ANSWER");
  return ok(await errandView(prisma, viewer, id));
});
