import { cache } from "react";
import { blockedWith } from "@ride/db/blocks";
import { customerWaits, pharmacyTasks, type ErrandStatusName, type PharmacyDeskFacts } from "@ride/db/errands";
import { prisma } from "./prisma";
import type { PortalSession } from "./session";

/** What `pharmacyTasks` reads. No text: counting the work never decrypts what a customer wrote. */
export const deskSelect = {
  customerId: true,
  status: true,
  needsPrescription: true,
  scriptKey: true,
  scriptCheckedAt: true,
  callRequiredAt: true,
  callDoneAt: true,
  balanceConfirmedAt: true,
} as const;

interface DeskRow {
  customerId: string;
  status: string;
  needsPrescription: boolean;
  scriptKey: string | null;
  scriptCheckedAt: Date | null;
  callRequiredAt: Date | null;
  callDoneAt: Date | null;
  balanceConfirmedAt: Date | null;
}

/** `closed`: the customers this pharmacist can no longer write to (`blockedWith`). */
export function deskFacts(e: DeskRow, lastAuthor: PharmacyDeskFacts["lastAuthor"], closed: readonly string[]): PharmacyDeskFacts {
  return {
    contactClosed: closed.includes(e.customerId),
    status: e.status as ErrandStatusName,
    needsPrescription: e.needsPrescription,
    scriptSent: e.scriptKey !== null,
    scriptChecked: e.scriptCheckedAt !== null,
    callWaiting: e.callRequiredAt !== null && e.callDoneAt === null,
    balanceConfirmed: e.balanceConfirmedAt !== null,
    lastAuthor,
  };
}

/**
 * The partner pharmacy's work waiting, for the menu and the overview; null for anyone else.
 * Cached for the request, since the layout and the overview both ask.
 */
export const pharmacyDesk = cache(async (session: Pick<PortalSession, "userId" | "merchantId">) => {
  if (session.merchantId === null) return null;
  const pharmacy = await prisma.store.findFirst({ where: { merchantId: session.merchantId, isPharmacy: true }, select: { id: true } });
  if (!pharmacy) return null;
  const closed = await blockedWith(prisma, session.userId);
  const open = await prisma.errand.findMany({
    where: { kind: "PHARMACY", payeeUserId: session.userId, status: { in: ["REQUESTED", "ACCEPTED", "DEPOSIT_CONFIRMED", "PACKED"] } },
    select: { ...deskSelect, messages: { orderBy: { createdAt: "desc" }, take: 1, select: { author: true } } },
  });
  const tasks = open.map((e) => pharmacyTasks(deskFacts(e, e.messages[0]?.author ?? null, closed)));
  return { waiting: tasks.filter(customerWaits).length, questions: tasks.filter((t) => t.includes("REPLY")).length };
});
