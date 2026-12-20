/**
 * Pure parsers for the owner's console forms (backlog R6, ADR 0015): registering
 * a member, approving one, recording what they paid towards their joining and
 * administration fees, the normal plan, the offer, and raising a month's
 * administration fees. No database import, so each is unit-tested on its own.
 */

import { normaliseSaMobile } from "@ride/db/otp";
import { isMonthKey, lastCompleteMonth } from "@ride/db/membership";
import { DOCUMENT_KINDS, VEHICLE_TYPES, type RegisterMemberInput } from "@ride/db/members";
import type { FormResult } from "./event-forms";
import { parseSastDateTime } from "./event-forms";

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

const RANDS = /^\d{1,6}(\.\d{1,2})?$/;
const MAX_FEE = 10_000;
const ENTRY_KEY = /^[0-9a-f-]{36}$/;
const ID = /^[A-Za-z0-9_-]{1,64}$/;

function rands(value: unknown, { allowZero }: { allowZero: boolean }): number | null {
  const raw = text(value);
  if (!RANDS.test(raw)) return null;
  const n = Number(raw);
  if (n > MAX_FEE || (!allowZero && n <= 0)) return null;
  return Math.round(n * 100) / 100;
}

/** A date typed as YYYY-MM-DD, read as midnight in South Africa. */
function parseSastDate(value: unknown): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text(value));
  if (!match) return null;
  const [, y, m, d] = match.map(Number);
  // Refuse a day the month does not have (2027-02-30 would roll into March).
  const day = new Date(Date.UTC(y, m - 1, d));
  if (day.getUTCFullYear() !== y || day.getUTCMonth() !== m - 1 || day.getUTCDate() !== d) return null;
  return new Date(day.getTime() - 2 * 60 * 60_000);
}

// ─── Registering a member ─────────────────────────────────────

export const DOCUMENT_LABELS: Record<(typeof DOCUMENT_KINDS)[number], string> = {
  DRIVING_PERMIT: "Driving permit",
  OPERATING_LICENCE: "Operating licence",
  VEHICLE_LICENCE: "Vehicle licence",
  INSURANCE: "Insurance",
};

const PLATE = /^[A-Z0-9 -]{2,12}$/;
const LICENCE = /^[A-Z0-9]{6,20}$/;

/**
 * A driver or scooter rider, their vehicle, and any documents the admin has in
 * hand. A rider's vehicle is a scooter or bicycle; a driver's anything else.
 */
export function parseRegisterMemberForm(input: Record<string, unknown>, now = new Date()): FormResult<RegisterMemberInput> {
  const errors: Record<string, string> = {};
  const kind = text(input.kind);
  if (kind !== "DRIVER" && kind !== "RIDER" && kind !== "ERRAND_AGENT") errors.kind = "A driver, a scooter rider or an Errand Agent";
  // An Errand Agent shops on foot (ADR 0017): no vehicle, licence or documents.
  const agent = kind === "ERRAND_AGENT";
  const name = text(input.name).slice(0, 80);
  if (name.length < 2) errors.name = "Their name as it should show to customers";
  const phone = normaliseSaMobile(text(input.phone));
  if (!phone) errors.phone = "A South African mobile number, such as 082 123 4567";

  const licenseRaw = text(input.licenseNumber).replace(/\s+/g, "").toUpperCase();
  const licenseNumber = licenseRaw || null;
  if (kind === "DRIVER" && (!licenseNumber || !LICENCE.test(licenseNumber))) errors.licenseNumber = "The licence number on their driving licence card";
  if (kind === "RIDER" && licenseNumber && !LICENCE.test(licenseNumber)) errors.licenseNumber = "Leave empty, or the licence number";

  const idRaw = text(input.idNumber).replace(/\s+/g, "");
  const idNumber = idRaw || null;
  if (idNumber && !/^\d{13}$/.test(idNumber)) errors.idNumber = "Thirteen digits, or leave empty";

  const type = agent ? "SCOOTER" : text(input.vehicleType);
  const riderTypes = ["SCOOTER", "BICYCLE"];
  if (!(VEHICLE_TYPES as readonly string[]).includes(type)) errors.vehicleType = "Choose the vehicle";
  else if (kind === "RIDER" && !riderTypes.includes(type)) errors.vehicleType = "A scooter rider rides a scooter or a bicycle";
  else if (kind === "DRIVER" && riderTypes.includes(type)) errors.vehicleType = "A driver needs a car, bakkie, minivan or minibus";
  const make = text(input.make).slice(0, 40);
  if (!make && !agent) errors.make = "Such as Toyota";
  const model = text(input.model).slice(0, 40);
  if (!model && !agent) errors.model = "Such as Quantum";
  const year = Number(text(input.year));
  if (!agent && (!Number.isInteger(year) || year < 1980 || year > now.getUTCFullYear() + 1)) errors.year = "The year it was made";
  const color = text(input.color).slice(0, 30);
  if (!color && !agent) errors.color = "So passengers can spot it";
  const licensePlate = text(input.licensePlate).toUpperCase();
  if (!agent && !PLATE.test(licensePlate)) errors.licensePlate = "The number plate, such as ND 123-456";
  const seatsRaw = text(input.seats);
  const seats = seatsRaw ? Number(seatsRaw) : null;
  if (seats !== null && (!Number.isInteger(seats) || seats < 1 || seats > 22)) errors.seats = "Passenger seats, 1 to 22, or leave empty";

  const documents: RegisterMemberInput["documents"] = [];
  if (kind === "DRIVER") {
    for (const docKind of DOCUMENT_KINDS) {
      const reference = text(input[`doc_${docKind}`]).replace(/\s+/g, "").toUpperCase();
      const expiresRaw = text(input[`exp_${docKind}`]);
      if (!reference && !expiresRaw) continue;
      if (!/^[A-Z0-9/-]{4,40}$/.test(reference)) {
        errors[`doc_${docKind}`] = "The number on the document";
        continue;
      }
      const expiresOn = expiresRaw ? parseSastDate(expiresRaw) : null;
      if (expiresRaw && !expiresOn) errors[`exp_${docKind}`] = "A date, or leave empty";
      else if (expiresOn && expiresOn.getTime() < now.getTime()) errors[`exp_${docKind}`] = "This document has expired";
      documents.push({ kind: docKind, reference, expiresOn });
    }
  }

  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      kind: kind as RegisterMemberInput["kind"],
      name,
      phone: phone!,
      licenseNumber,
      idNumber,
      vehicle: agent ? null : { type: type as NonNullable<RegisterMemberInput["vehicle"]>["type"], make, model, year, color, licensePlate, seats },
      documents,
    },
  };
}

// ─── Approving and paying ─────────────────────────────────────

export function parseMemberIdForm(input: Record<string, unknown>): FormResult<{ userId: string }> {
  const userId = text(input.userId);
  if (!ID.test(userId)) return { ok: false, errors: { userId: "Which member?" } };
  return { ok: true, value: { userId } };
}

export interface MemberPaymentForm {
  userId: string;
  towards: "JOINING" | "ADMIN";
  amount: string;
  method: "EFT" | "CASH";
  reference: string;
  entryKey: string;
}

/** A payment towards the joining fee or administration fees: by EFT or cash, with a reference. */
export function parseMemberPaymentForm(input: Record<string, unknown>): FormResult<MemberPaymentForm> {
  const errors: Record<string, string> = {};
  const userId = text(input.userId);
  if (!ID.test(userId)) errors.userId = "Which member?";
  const towards = text(input.towards);
  if (towards !== "JOINING" && towards !== "ADMIN") errors.towards = "The joining fee or the administration fee";
  const amount = rands(input.amount, { allowZero: false });
  if (amount === null) errors.amount = "An amount in rands, more than 0";
  const method = text(input.method);
  if (method !== "EFT" && method !== "CASH") errors.method = "EFT or cash";
  const reference = text(input.reference).slice(0, 120);
  if (reference.length < 2) errors.reference = "The EFT reference, or the cash receipt number";
  const entryKey = text(input.entryKey);
  if (!ENTRY_KEY.test(entryKey)) errors.entryKey = "Reload the page and try again";
  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      userId,
      towards: towards as MemberPaymentForm["towards"],
      amount: amount!.toFixed(2),
      method: method as MemberPaymentForm["method"],
      reference,
      entryKey,
    },
  };
}

// ─── The plan and the offer ───────────────────────────────────

export interface FeeScheduleForm {
  plan: "STANDARD" | "ERRAND_AGENT";
  joiningFee: number;
  adminFeeMonthly: number;
  effectiveFrom: Date;
  note: string | null;
}

/**
 * A new version of the normal plan. It starts now, or at a time ahead: never in
 * the past, because members already approved were charged under the old one.
 */
export function parseFeeScheduleForm(input: Record<string, unknown>, now = new Date()): FormResult<FeeScheduleForm> {
  const errors: Record<string, string> = {};
  const joiningFee = rands(input.joiningFee, { allowZero: true });
  if (joiningFee === null) errors.joiningFee = "An amount in rands, 0 or more";
  const adminFeeMonthly = rands(input.adminFeeMonthly, { allowZero: true });
  if (adminFeeMonthly === null) errors.adminFeeMonthly = "An amount in rands, 0 or more";
  const raw = text(input.effectiveFrom);
  const parsed = raw ? parseSastDateTime(raw) : now;
  if (!parsed) errors.effectiveFrom = "A date and time, or leave empty for now";
  else if (parsed.getTime() < now.getTime() - 60_000) errors.effectiveFrom = "Now or later: a change never reaches back";
  const note = text(input.note).slice(0, 200);
  if (note.length < 3) errors.note = "Why the fees change, for the record";
  // Errand Agents have their own plan (the owner's decision, 20 December 2026).
  const plan = text(input.plan) || "STANDARD";
  if (plan !== "STANDARD" && plan !== "ERRAND_AGENT") errors.plan = "Choose the plan";
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { joiningFee: joiningFee!, adminFeeMonthly: adminFeeMonthly!, effectiveFrom: parsed!, note, plan: plan as "STANDARD" | "ERRAND_AGENT" } };
}

export interface PromotionForm {
  promotionId: string | null;
  name: string;
  joiningFee: number;
  freeAdminMonths: number;
  startsAt: Date;
  endsAt: Date;
}

/** An offer: its joining fee, free months, and when it runs (it ends before `endsAt`). */
export function parsePromotionForm(input: Record<string, unknown>): FormResult<PromotionForm> {
  const errors: Record<string, string> = {};
  const idRaw = text(input.promotionId);
  const promotionId = idRaw || null;
  if (promotionId && !ID.test(promotionId)) errors.promotionId = "Reload the page and try again";
  const name = text(input.name).slice(0, 60);
  if (name.length < 3) errors.name = "Such as Launch offer";
  const joiningFee = rands(input.joiningFee, { allowZero: true });
  if (joiningFee === null) errors.joiningFee = "An amount in rands, 0 or more";
  const months = Number(text(input.freeAdminMonths));
  if (!Number.isInteger(months) || months < 0 || months > 24) errors.freeAdminMonths = "Whole months, 0 to 24";
  const startsAt = parseSastDateTime(input.startsAt);
  if (!startsAt) errors.startsAt = "When the offer starts";
  const endsAt = parseSastDateTime(input.endsAt);
  if (!endsAt) errors.endsAt = "When the offer ends";
  else if (startsAt && endsAt.getTime() <= startsAt.getTime()) errors.endsAt = "After the start";
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { promotionId, name, joiningFee: joiningFee!, freeAdminMonths: months, startsAt: startsAt!, endsAt: endsAt! } };
}

/** A month to raise administration fees for: one that has ended. */
export function parseRaiseForm(input: Record<string, unknown>, now = new Date()): FormResult<{ month: string }> {
  const month = text(input.month);
  if (!isMonthKey(month)) return { ok: false, errors: { month: "Choose a month" } };
  if (month > lastCompleteMonth(now)) return { ok: false, errors: { month: "Only a month that has ended can be billed" } };
  return { ok: true, value: { month } };
}
