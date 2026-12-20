import { joiningFeeOutstanding, joiningRefusal } from "@ride/db/membership";
import { prisma } from "./prisma";

/**
 * Why a member may not go online because their joining fee is unpaid, or null
 * (backlog R6, ADR 0015). Derived from the ledger on every request: the joining
 * fee rows only, so the R500 limit on trip and administration fees stays a
 * separate rule. A member approved before R6 has no joining fee row and is not
 * held back.
 */
export async function joiningFeeRefusal(userId: string): Promise<string | null> {
  const entries = await prisma.ledgerEntry.findMany({
    where: { operatorUserId: userId, kind: { in: ["JOINING_FEE_DUE", "JOINING_FEE_PAID"] } },
    select: { kind: true, amount: true },
  });
  return joiningRefusal(joiningFeeOutstanding(entries));
}
