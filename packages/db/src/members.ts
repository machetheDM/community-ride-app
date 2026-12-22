import { randomUUID } from "node:crypto";
import { recordAuditStrict } from "./audit";
import { encryptField, protectIdNumber } from "./crypto";
import {
  JOINING_SOURCE,
  adminFeeOutstanding,
  feeScheduleAt,
  planFor,
  joiningFeeOutstanding,
  promotionAt,
  termsForNewMember,
  type MemberKindName,
  type NewMemberTerms,
  type PaymentMethodName,
} from "./membership";
import type { Prisma, PrismaClient } from "./generated/prisma/index";

/**
 * The owner's steps on members (backlog R6, ADR 0015): registering a driver or
 * scooter rider, approving them, and recording what they paid towards their
 * joining and administration fees. Used by the portal's Server Actions and run
 * as `ride_portal` in the integration suite, so the grants are proved, not hoped.
 *
 * Each step writes its audit row in the same transaction as its change.
 */

type Db = Pick<PrismaClient, "$transaction">;

export interface Actor {
  userId: string;
  role: string;
}

export type StepResult<T> = { ok: true; value: T } | { ok: false; error: string };

export const DOCUMENT_KINDS = ["DRIVING_PERMIT", "OPERATING_LICENCE", "VEHICLE_LICENCE", "INSURANCE"] as const;
export type DocumentKindName = (typeof DOCUMENT_KINDS)[number];

export const VEHICLE_TYPES = ["SEDAN", "MINIVAN", "BAKKIE", "MINIBUS", "SCOOTER", "BICYCLE"] as const;
export type VehicleTypeName = (typeof VEHICLE_TYPES)[number];

export interface RegisterMemberInput {
  kind: MemberKindName;
  name: string;
  /** Already normalised to +27 and nine digits. */
  phone: string;
  /** Drivers only. */
  licenseNumber: string | null;
  idNumber: string | null;
  /** Null for an Errand Agent, who has no vehicle. */
  vehicle: { type: VehicleTypeName; make: string; model: string; year: number; color: string; licensePlate: string; seats: number | null } | null;
  documents: { kind: DocumentKindName; reference: string; expiresOn: Date | null }[];
}

function uniqueTarget(error: unknown): string | null {
  const e = error as { code?: string; meta?: { target?: unknown; driverAdapterError?: { cause?: { constraint?: { fields?: string[] } } } }; message?: string };
  if (e?.code !== "P2002") return null;
  const fields = e.meta?.driverAdapterError?.cause?.constraint?.fields ?? e.meta?.target;
  return Array.isArray(fields) ? fields.join(",") : String(fields ?? e.message ?? "");
}

const DUPLICATE_MESSAGES: [RegExp, string][] = [
  [/phone/i, "That phone number already has an account."],
  [/licenseNumber/i, "That driving licence number is already registered."],
  [/licensePlate/i, "That number plate is already registered."],
  [/idNumberHash/i, "That ID number is already registered."],
];

/**
 * Adds a member's account, profile, vehicle and documents, unapproved. The
 * account is created through `ride.register_member_user`, the only way the
 * portal's role can insert a user, and it refuses any role but DRIVER and
 * RIDER (migration 9i_membership_fees). Documents an admin records from the
 * original papers are recorded as checked by that admin.
 */
export async function registerMember(
  db: Db,
  input: RegisterMemberInput,
  actor: Actor,
  ip: string | null = null
): Promise<StepResult<{ userId: string }>> {
  if (input.kind === "DRIVER" && !input.licenseNumber) return { ok: false, error: "A driver needs a driving licence number." };
  if (input.kind !== "ERRAND_AGENT" && !input.vehicle) return { ok: false, error: "A driver or rider needs a vehicle." };
  const userId = randomUUID();
  try {
    await db.$transaction(async (tx) => {
      const taken = await tx.user.findUnique({ where: { phone: input.phone }, select: { id: true } });
      if (taken) throw Object.assign(new Error("phone taken"), { code: "P2002", meta: { target: ["phone"] } });

      await tx.$executeRaw`SELECT ride.register_member_user(${userId}, ${input.phone}, ${input.name}, ${input.kind})`;
      const id = input.idNumber ? protectIdNumber(input.idNumber) : {};
      const v = input.vehicle;
      const vehicle = v && {
        type: v.type,
        make: v.make,
        model: v.model,
        year: v.year,
        color: v.color,
        licensePlate: v.licensePlate,
        seats: v.seats,
      };
      if (input.kind === "ERRAND_AGENT") {
        // An Errand Agent shops on foot; a scooter rider delivers the bags (ADR 0017).
        await tx.shopperProfile.create({ data: { userId }, select: { userId: true } });
      } else if (input.kind === "DRIVER" && vehicle) {
        const driver = await tx.driver.create({ data: { userId, licenseNumber: input.licenseNumber!, ...id }, select: { id: true } });
        await tx.vehicle.create({ data: { ...vehicle, driverId: driver.id }, select: { id: true } });
      } else if (vehicle) {
        const rider = await tx.rider.create({ data: { userId, ...id }, select: { id: true } });
        await tx.vehicle.create({ data: { ...vehicle, riderId: rider.id }, select: { id: true } });
      }
      const now = new Date();
      for (const doc of input.documents) {
        const reference = doc.reference.replace(/\s+/g, "").toUpperCase();
        await tx.operatorDocument.create({
          data: {
            userId,
            kind: doc.kind,
            referenceEnc: encryptField(reference),
            referenceLast4: reference.slice(-4),
            expiresOn: doc.expiresOn,
            status: "VERIFIED",
            note: "Recorded by an admin from the original",
            verifiedById: actor.userId,
            verifiedAt: now,
          },
          select: { id: true },
        });
      }
      await recordAuditStrict(tx, {
        actorUserId: actor.userId,
        actorRole: actor.role,
        action: "member.register",
        entityType: "User",
        entityId: userId,
        ip,
        detail: { channel: "portal", kind: input.kind, documents: input.documents.map((d) => d.kind), vehicleType: input.vehicle?.type ?? null },
      });
    });
  } catch (error) {
    const target = uniqueTarget(error);
    if (target !== null) {
      const match = DUPLICATE_MESSAGES.find(([pattern]) => pattern.test(target));
      return { ok: false, error: match?.[1] ?? "Something in this form is already registered." };
    }
    throw error;
  }
  return { ok: true, value: { userId } };
}

export interface ApprovedMember {
  userId: string;
  terms: NewMemberTerms | null;
  grandfathered: boolean;
}

/**
 * Approves a member and their vehicle, writes their terms and raises their
 * joining fee, in one transaction. Conditional on the member still being
 * unapproved, so two admins approving at once charge once. Nobody approves
 * themselves. A member who already has terms (grandfathered) is approved
 * without a new fee.
 */
export async function approveMember(
  db: Db,
  userId: string,
  actor: Actor,
  options: { ip?: string | null; now?: Date } = {}
): Promise<StepResult<ApprovedMember>> {
  if (userId === actor.userId) return { ok: false, error: "You cannot approve yourself." };
  const now = options.now ?? new Date();
  type Outcome = StepResult<ApprovedMember>;
  return db.$transaction(async (tx): Promise<Outcome> => {
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: {
        role: true,
        isActive: true,
        driverProfile: { select: { id: true, isApproved: true, vehicle: { select: { id: true } } } },
        riderProfile: { select: { id: true, isApproved: true, vehicle: { select: { id: true } } } },
        shopperProfile: { select: { userId: true, isApproved: true } },
        membership: { select: { id: true, grandfathered: true } },
      },
    });
    if (!user || !user.isActive) return { ok: false, error: "That member no longer exists." };
    const kind: MemberKindName | null =
      user.role === "DRIVER" ? "DRIVER" : user.role === "RIDER" ? "RIDER" : user.role === "ERRAND_AGENT" ? "ERRAND_AGENT" : null;
    if (kind === "ERRAND_AGENT") {
      if (!user.shopperProfile) return { ok: false, error: "This Errand Agent has no profile." };
      const written = await tx.shopperProfile.updateMany({
        where: { userId, isApproved: false },
        data: { isApproved: true, approvedById: actor.userId, approvedAt: now },
      });
      if (written.count !== 1) return { ok: false, error: "Someone has already approved this member." };
    } else {
      const profile = kind === "DRIVER" ? user.driverProfile : kind === "RIDER" ? user.riderProfile : null;
      if (!kind || !profile) return { ok: false, error: "Only drivers, scooter riders and Errand Agents can be approved here." };
      if (!profile.vehicle) return { ok: false, error: "Add their vehicle before approving them." };
      const written =
        kind === "DRIVER"
          ? await tx.driver.updateMany({ where: { id: profile.id, isApproved: false }, data: { isApproved: true } })
          : await tx.rider.updateMany({ where: { id: profile.id, isApproved: false }, data: { isApproved: true } });
      if (written.count !== 1) return { ok: false, error: "Someone has already approved this member." };
      await tx.vehicle.updateMany({ where: { id: profile.vehicle.id }, data: { isApproved: true } });
    }

    let terms: NewMemberTerms | null = null;
    if (!user.membership) {
      const schedule = await feeScheduleAt(tx, now, planFor(kind));
      if (!schedule) throw new Error("No fee plan is in force: set one in Fees before approving members.");
      const promotion = await promotionAt(tx, now);
      terms = termsForNewMember(schedule, promotion, now);
      await tx.membership.create({
        data: {
          userId,
          kind,
          joinedAt: now,
          feeScheduleId: terms.feeScheduleId,
          promotionId: terms.promotionId,
          normalJoiningFee: terms.normalJoiningFee.toFixed(2),
          joiningFee: terms.joiningFee.toFixed(2),
          freeAdminMonths: terms.freeAdminMonths,
          adminFeeFromMonth: terms.adminFeeFromMonth,
          approvedById: actor.userId,
        },
        select: { id: true },
      });
      if (terms.joiningFee > 0) {
        await tx.ledgerEntry.create({
          data: {
            operatorUserId: userId,
            kind: "JOINING_FEE_DUE",
            amount: terms.joiningFee.toFixed(2),
            sourceType: JOINING_SOURCE,
            sourceId: userId,
            note: terms.promotionId ? "Joining fee, launch offer" : "Joining fee",
            recordedById: actor.userId,
          },
          select: { id: true },
        });
      }
    }

    await recordAuditStrict(tx, {
      actorUserId: actor.userId,
      actorRole: actor.role,
      action: "member.approve",
      entityType: "User",
      entityId: userId,
      ip: options.ip ?? null,
      detail: terms
        ? { channel: "portal", kind, ...terms }
        : { channel: "portal", kind, grandfathered: user.membership?.grandfathered ?? false, joiningFee: 0 },
    });
    return { ok: true, value: { userId, terms, grandfathered: user.membership?.grandfathered ?? false } };
  });
}

/**
 * Who owes us fees, and so whose payments an admin records: drivers, scooter riders, Errand
 * Agents, and the partner pharmacy, which owes our share of its service fee (ADR 0017). The
 * Operators page and the owner's dashboard list these same people.
 */
export const OWES_FEES = {
  OR: [
    { role: { in: ["DRIVER", "RIDER", "ERRAND_AGENT"] } },
    { role: "MERCHANT", merchantProfile: { stores: { some: { isPharmacy: true } } } },
  ],
} satisfies Prisma.UserWhereInput;

export interface OperatorEntryInput {
  kind: "FEE_PAID" | "ADJUSTMENT";
  operatorUserId: string;
  /** Rands with two decimals, as a string; an adjustment may be negative. */
  amount: string;
  note: string;
  /** The form's one-time key: the same submission twice is recorded once. */
  entryKey: string;
}

/** Records a payment or correction on an operator's fees. Events only: no balance is stored. */
export async function recordOperatorEntry(
  db: Db,
  input: OperatorEntryInput,
  actor: Actor,
  ip: string | null = null
): Promise<StepResult<{ id: string | null }>> {
  if (input.operatorUserId === actor.userId) return { ok: false, error: "You cannot record money against your own account" };
  try {
    return await db.$transaction(async (tx): Promise<StepResult<{ id: string | null }>> => {
      const operator = await tx.user.findFirst({ where: { id: input.operatorUserId, ...OWES_FEES }, select: { id: true } });
      if (!operator) return { ok: false, error: "Not an operator" };
      const row = await tx.ledgerEntry.create({
        data: {
          operatorUserId: input.operatorUserId,
          kind: input.kind,
          amount: input.amount,
          sourceType: input.kind === "FEE_PAID" ? "PAYMENT" : "MANUAL",
          sourceId: input.entryKey,
          note: input.note,
          recordedById: actor.userId,
        },
        select: { id: true },
      });
      await recordAuditStrict(tx, {
        actorUserId: actor.userId,
        actorRole: actor.role,
        action: input.kind === "FEE_PAID" ? "ledger.payment" : "ledger.adjustment",
        entityType: "LedgerEntry",
        entityId: row.id,
        ip,
        detail: { channel: "portal", operatorUserId: input.operatorUserId, amount: input.amount },
      });
      return { ok: true, value: { id: row.id } };
    });
  } catch (error) {
    // The same form submitted twice carries the same key: recorded once.
    if ((error as { code?: string }).code === "P2002") return { ok: true, value: { id: null } };
    throw error;
  }
}

export interface MemberPaymentInput {
  userId: string;
  towards: "JOINING" | "ADMIN";
  /** Rands with two decimals, as a string. */
  amount: string;
  method: PaymentMethodName;
  reference: string;
  /** The form's one-time key: the same submission twice is recorded once. */
  entryKey: string;
}

/**
 * Records a payment towards the joining fee or administration fees. Never more
 * than is outstanding on that fee: money beyond it belongs to another line, and
 * an admin records it there.
 */
export async function recordMemberPayment(
  db: Db,
  input: MemberPaymentInput,
  actor: Actor,
  ip: string | null = null
): Promise<StepResult<{ id: string | null }>> {
  if (input.userId === actor.userId) return { ok: false, error: "You cannot record money against your own account." };
  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) return { ok: false, error: "An amount in rands, more than 0." };
  try {
    return await db.$transaction(async (tx): Promise<StepResult<{ id: string | null }>> => {
      const user = await tx.user.findUnique({ where: { id: input.userId }, select: { role: true } });
      if (!user || (user.role !== "DRIVER" && user.role !== "RIDER" && user.role !== "ERRAND_AGENT")) return { ok: false, error: "Not a member." };
      const kinds = input.towards === "JOINING" ? (["JOINING_FEE_DUE", "JOINING_FEE_PAID"] as const) : (["ADMIN_FEE_DUE", "ADMIN_FEE_PAID"] as const);
      const entries = await tx.ledgerEntry.findMany({ where: { operatorUserId: input.userId, kind: { in: [...kinds] } }, select: { kind: true, amount: true } });
      const outstanding = input.towards === "JOINING" ? joiningFeeOutstanding(entries) : adminFeeOutstanding(entries);
      if (Math.round(amount * 100) > Math.round(outstanding * 100)) {
        return { ok: false, error: `Only R${outstanding.toFixed(2)} is outstanding on this fee.` };
      }
      const row = await tx.ledgerEntry.create({
        data: {
          operatorUserId: input.userId,
          kind: kinds[1],
          amount: amount.toFixed(2),
          sourceType: "PAYMENT",
          sourceId: input.entryKey,
          paymentMethod: input.method,
          note: input.reference,
          recordedById: actor.userId,
        },
        select: { id: true },
      });
      await recordAuditStrict(tx, {
        actorUserId: actor.userId,
        actorRole: actor.role,
        action: input.towards === "JOINING" ? "ledger.joining_fee.payment" : "ledger.admin_fee.payment",
        entityType: "LedgerEntry",
        entityId: row.id,
        ip,
        detail: { channel: "portal", operatorUserId: input.userId, amount: amount.toFixed(2), method: input.method },
      });
      return { ok: true, value: { id: row.id } };
    });
  } catch (error) {
    // The same form submitted twice carries the same key: recorded once.
    if ((error as { code?: string }).code === "P2002") return { ok: true, value: { id: null } };
    throw error;
  }
}
