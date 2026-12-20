import { describe, it, expect } from "@jest/globals";
import {
  parseFeeScheduleForm,
  parseMemberPaymentForm,
  parsePromotionForm,
  parseRaiseForm,
  parseRegisterMemberForm,
} from "../../../../merchant-portal/src/lib/member-forms";

/** The owner's console forms (backlog R6), tested here because the portal has no test runner. */

const KEY = "3f2b8c1e-5d4a-4e6b-9c7d-1a2b3c4d5e6f";
const now = new Date("2026-12-19T10:00:00+02:00");

const driver = {
  kind: "DRIVER",
  name: "Test Driver",
  phone: "082 000 1111",
  licenseNumber: "ab 123456",
  idNumber: "",
  vehicleType: "MINIBUS",
  make: "Toyota",
  model: "Quantum",
  year: "2019",
  color: "White",
  licensePlate: "nd 123-456",
  seats: "15",
  doc_DRIVING_PERMIT: "DP 1234 5678",
  exp_DRIVING_PERMIT: "2028-01-31",
};

describe("registering a member", () => {
  it("reads a minibus driver, with the phone normalised and one document", () => {
    const result = parseRegisterMemberForm(driver, now);
    expect(result).toMatchObject({
      ok: true,
      value: {
        kind: "DRIVER",
        phone: "+27820001111",
        licenseNumber: "AB123456",
        idNumber: null,
        vehicle: { type: "MINIBUS", licensePlate: "ND 123-456", seats: 15, year: 2019 },
        documents: [{ kind: "DRIVING_PERMIT", reference: "DP12345678" }],
      },
    });
  });

  it("needs a driver's licence number, and a driver's vehicle to be a car", () => {
    const result = parseRegisterMemberForm({ ...driver, licenseNumber: "", vehicleType: "SCOOTER" }, now);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.licenseNumber).toBeDefined();
      expect(result.errors.vehicleType).toBeDefined();
    }
  });

  it("reads a scooter rider with no licence and no documents", () => {
    const result = parseRegisterMemberForm({ ...driver, kind: "RIDER", licenseNumber: "", vehicleType: "SCOOTER", seats: "", doc_DRIVING_PERMIT: "", exp_DRIVING_PERMIT: "" }, now);
    expect(result).toMatchObject({ ok: true, value: { kind: "RIDER", licenseNumber: null, documents: [] } });
  });

  it("refuses an ID number that is not thirteen digits, and an expired document", () => {
    const result = parseRegisterMemberForm({ ...driver, idNumber: "12345", exp_DRIVING_PERMIT: "2026-01-01" }, now);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.idNumber).toBeDefined();
      expect(result.errors.exp_DRIVING_PERMIT).toBe("This document has expired");
    }
  });

  it("refuses a day the month does not have", () => {
    const result = parseRegisterMemberForm({ ...driver, exp_DRIVING_PERMIT: "2028-02-30" }, now);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.exp_DRIVING_PERMIT).toBe("A date, or leave empty");
  });

  it("refuses a number that is not a South African mobile", () => {
    expect(parseRegisterMemberForm({ ...driver, phone: "12345" }, now).ok).toBe(false);
  });
});

describe("a joining or administration fee payment", () => {
  it("reads an EFT towards the joining fee", () => {
    expect(parseMemberPaymentForm({ userId: "u1", towards: "JOINING", amount: "150", method: "EFT", reference: "EFT 991", entryKey: KEY })).toEqual({
      ok: true,
      value: { userId: "u1", towards: "JOINING", amount: "150.00", method: "EFT", reference: "EFT 991", entryKey: KEY },
    });
  });

  it("needs EFT or cash, a positive amount and a reference", () => {
    const result = parseMemberPaymentForm({ userId: "u1", towards: "TRIP", amount: "0", method: "CARD", reference: "", entryKey: KEY });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(Object.keys(result.errors).sort()).toEqual(["amount", "method", "reference", "towards"]);
  });
});

describe("the normal fees and the offer", () => {
  it("saves new fees from now when no time is given", () => {
    expect(parseFeeScheduleForm({ joiningFee: "300", adminFeeMonthly: "150", effectiveFrom: "", note: "Owner's prices" }, now)).toEqual({
      ok: true,
      value: { joiningFee: 300, adminFeeMonthly: 150, effectiveFrom: now, note: "Owner's prices", plan: "STANDARD" },
    });
  });

  it("saves a version of the Errand Agents' own plan", () => {
    const result = parseFeeScheduleForm({ joiningFee: "300", adminFeeMonthly: "100", note: "Agents", plan: "ERRAND_AGENT" }, now);
    expect(result).toMatchObject({ ok: true, value: { plan: "ERRAND_AGENT", adminFeeMonthly: 100 } });
    expect(parseFeeScheduleForm({ joiningFee: "300", adminFeeMonthly: "100", note: "Agents", plan: "ADMIN" }, now).ok).toBe(false);
  });

  it("registers an Errand Agent with no vehicle", () => {
    const result = parseRegisterMemberForm({ kind: "ERRAND_AGENT", name: "Test Agent", phone: "0821234567" }, now);
    expect(result).toMatchObject({ ok: true, value: { kind: "ERRAND_AGENT", vehicle: null, documents: [] } });
  });

  it("never lets a change reach back into the past", () => {
    const result = parseFeeScheduleForm({ joiningFee: "300", adminFeeMonthly: "150", effectiveFrom: "2026-12-01T00:00", note: "back" }, now);
    expect(result.ok).toBe(false);
  });

  it("reads the launch offer, with its dates in South African time", () => {
    const result = parsePromotionForm({ name: "Launch offer", joiningFee: "150", freeAdminMonths: "3", startsAt: "2027-01-01T00:00", endsAt: "2027-04-01T00:00" });
    expect(result).toMatchObject({ ok: true, value: { promotionId: null, joiningFee: 150, freeAdminMonths: 3 } });
    if (result.ok) expect(result.value.startsAt.toISOString()).toBe("2026-12-31T22:00:00.000Z");
  });

  it("needs the offer to end after it starts, and whole free months", () => {
    const result = parsePromotionForm({ name: "Launch offer", joiningFee: "150", freeAdminMonths: "1.5", startsAt: "2027-04-01T00:00", endsAt: "2027-01-01T00:00" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(Object.keys(result.errors).sort()).toEqual(["endsAt", "freeAdminMonths"]);
  });
});

describe("raising a month's administration fees", () => {
  it("takes a month that has ended, and not this one", () => {
    expect(parseRaiseForm({ month: "2026-11" }, now)).toEqual({ ok: true, value: { month: "2026-11" } });
    expect(parseRaiseForm({ month: "2026-12" }, now).ok).toBe(false);
    expect(parseRaiseForm({ month: "Nov" }, now).ok).toBe(false);
  });
});
