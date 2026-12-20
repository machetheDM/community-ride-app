import { protectIdNumber } from "../src/crypto";
import { addMonths, monthKey, termsForNewMember } from "../src/membership";
import type { PrismaClient } from "../src/generated/prisma/index";

/**
 * Demo membership fees (backlog R6, ADR 0015), so the owner's console has
 * something to show. Runs after the operators exist. Idempotent: every row has
 * a fixed key.
 *
 * - The launch offer, with DEMO dates (two weeks ago to eleven weeks ahead). Its
 *   real dates are the owner's to set in the portal.
 * - Sipho joined on the normal plan six weeks ago and paid R300 by EFT.
 * - Thandi and Bongani joined on the launch offer and paid R150 in cash.
 * - Nomsa is registered and waiting for the owner's approval.
 *
 * Every demo operator's joining fee is paid, so the phone rehearsal can still put
 * them online.
 */

const DAY = 86_400_000;

export async function seedMembership(prisma: PrismaClient, adminId: string, now = new Date()): Promise<string[]> {
  const schedule = await prisma.feeSchedule.findFirst({ where: { effectiveFrom: { lte: now } }, orderBy: { effectiveFrom: "desc" } });
  if (!schedule) return ["no fee plan in force: membership demo skipped"];
  const plan = { id: schedule.id, joiningFee: Number(schedule.joiningFee), adminFeeMonthly: Number(schedule.adminFeeMonthly), effectiveFrom: schedule.effectiveFrom };

  const offer = await prisma.promotion.upsert({
    where: { id: "promotion-demo-launch" },
    update: {},
    create: {
      id: "promotion-demo-launch",
      name: "Launch offer",
      joiningFee: "150.00",
      freeAdminMonths: 3,
      startsAt: new Date(now.getTime() - 14 * DAY),
      endsAt: new Date(now.getTime() + 77 * DAY),
      createdById: adminId,
    },
  });
  const launch = { id: offer.id, name: offer.name, joiningFee: Number(offer.joiningFee), freeAdminMonths: offer.freeAdminMonths, startsAt: offer.startsAt, endsAt: offer.endsAt };

  const members: { phone: string; joinedDaysAgo: number; onOffer: boolean; method: "EFT" | "CASH" }[] = [
    { phone: "+27820000002", joinedDaysAgo: 42, onOffer: false, method: "EFT" },
    { phone: "+27820000003", joinedDaysAgo: 10, onOffer: true, method: "CASH" },
    { phone: "+27820000005", joinedDaysAgo: 5, onOffer: true, method: "CASH" },
  ];
  let joined = 0;
  for (const m of members) {
    const user = await prisma.user.findUnique({ where: { phone: m.phone }, select: { id: true, role: true } });
    if (!user || (user.role !== "DRIVER" && user.role !== "RIDER")) continue;
    const joinedAt = new Date(now.getTime() - m.joinedDaysAgo * DAY);
    // The offer only for those who joined while it ran.
    const terms = termsForNewMember(plan, m.onOffer ? launch : null, joinedAt);
    await prisma.membership.upsert({
      where: { userId: user.id },
      update: {},
      create: {
        userId: user.id,
        kind: user.role,
        joinedAt,
        feeScheduleId: terms.feeScheduleId,
        promotionId: terms.promotionId,
        normalJoiningFee: terms.normalJoiningFee.toFixed(2),
        joiningFee: terms.joiningFee.toFixed(2),
        freeAdminMonths: terms.freeAdminMonths,
        adminFeeFromMonth: terms.adminFeeFromMonth,
        approvedById: adminId,
      },
    });
    const membership = await prisma.membership.findUniqueOrThrow({ where: { userId: user.id } });
    const fee = Number(membership.joiningFee);
    if (fee > 0) {
      await prisma.ledgerEntry.createMany({
        skipDuplicates: true,
        data: [
          { operatorUserId: user.id, kind: "JOINING_FEE_DUE", amount: fee.toFixed(2), sourceType: "JOINING", sourceId: user.id, note: "Joining fee", recordedById: adminId, createdAt: joinedAt },
          {
            operatorUserId: user.id,
            kind: "JOINING_FEE_PAID",
            amount: fee.toFixed(2),
            sourceType: "PAYMENT",
            sourceId: `seed-joining-${user.id}`,
            paymentMethod: m.method,
            note: m.method === "EFT" ? "EFT DEMO-REF" : "Cash, receipt DEMO-1",
            recordedById: adminId,
            createdAt: new Date(joinedAt.getTime() + DAY),
          },
        ],
      });
    }
    joined += 1;
  }

  // ── A member waiting for approval ──────────────────────────────
  const nomsa = await prisma.user.upsert({
    where: { phone: "+27820000006" },
    update: {},
    create: { phone: "+27820000006", name: "Nomsa Rider", isVerified: false, role: "RIDER" },
  });
  const nomsaRider =
    (await prisma.rider.findUnique({ where: { userId: nomsa.id } })) ??
    (await prisma.rider.create({ data: { userId: nomsa.id, ...protectIdNumber("DEMO-RIDER-ID-0002"), isApproved: false } }));
  if (!(await prisma.vehicle.findUnique({ where: { riderId: nomsaRider.id } }))) {
    await prisma.vehicle.create({
      data: { riderId: nomsaRider.id, type: "SCOOTER", make: "Honda", model: "Wave", year: 2022, color: "Blue", licensePlate: "DEMO 004" },
    });
  }

  return [
    `the launch offer (R150 to join, 3 months free; demo dates ${monthKey(launch.startsAt)} to ${addMonths(monthKey(launch.endsAt), 0)})`,
    `${joined} memberships with their joining fees paid (Sipho on the normal plan, Thandi and Bongani on the offer)`,
    "1 rider waiting for approval (Nomsa Rider, +27820000006, Blue Honda Wave DEMO 004)",
  ];
}
