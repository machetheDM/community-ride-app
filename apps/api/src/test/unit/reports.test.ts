import { describe, expect, it } from "@jest/globals";
import {
  CATEGORIES_BY_SIDE,
  PLATE_WINDOW_HOURS,
  REPORT_WINDOW_DAYS,
  categoryAllowed,
  heldRefusal,
  plateShownFrom,
  plateVisible,
  withinReportWindow,
} from "@ride/db/reports";
import { reportSchema } from "@/lib/validate";
import { parseHoldForm, parseResolveForm } from "../../../../merchant-portal/src/lib/report-forms";

/** Threat model PL-4: the pure rules behind reports and the plate window. */

const HOUR = 3_600_000;

describe("the plate window", () => {
  const departAt = new Date("2026-12-05T18:00:00Z");

  it(`opens ${PLATE_WINDOW_HOURS} hours before departure, not a moment earlier`, () => {
    expect(plateShownFrom(departAt).toISOString()).toBe("2026-12-05T16:00:00.000Z");
    expect(plateVisible(departAt, new Date(departAt.getTime() - PLATE_WINDOW_HOURS * HOUR - 1))).toBe(false);
    expect(plateVisible(departAt, new Date(departAt.getTime() - PLATE_WINDOW_HOURS * HOUR))).toBe(true);
  });

  it("stays open after departure, when the passenger is in the vehicle anyway", () => {
    expect(plateVisible(departAt, new Date(departAt.getTime() + 5 * HOUR))).toBe(true);
  });
});

describe("report categories", () => {
  it("lets a passenger report a wrong vehicle and an operator who never came", () => {
    expect(categoryAllowed("PASSENGER", "WRONG_VEHICLE")).toBe(true);
    expect(categoryAllowed("PASSENGER", "NO_SHOW")).toBe(true);
  });

  it("keeps an operator to how a passenger behaved: no-shows are recorded at completion, not reported", () => {
    expect(categoryAllowed("OPERATOR", "WRONG_VEHICLE")).toBe(false);
    expect(categoryAllowed("OPERATOR", "NO_SHOW")).toBe(false);
    expect(categoryAllowed("OPERATOR", "HARASSMENT")).toBe(true);
  });

  it("refuses a category that does not exist", () => {
    expect(categoryAllowed("PASSENGER", "LATE")).toBe(false);
    expect(CATEGORIES_BY_SIDE.OPERATOR).not.toContain("LATE");
  });
});

describe("the report body", () => {
  it("takes a category and a trimmed note, and nothing that names a person", () => {
    const parsed = reportSchema.parse({ category: "HARASSMENT", note: "  Shouted at us all the way.  ", reportedUserId: "someone" });
    expect(parsed).toEqual({ category: "HARASSMENT", note: "Shouted at us all the way." });
  });

  it("refuses an empty note and an essay", () => {
    expect(reportSchema.safeParse({ category: "OTHER", note: "bad" }).success).toBe(false);
    expect(reportSchema.safeParse({ category: "OTHER", note: "x".repeat(501) }).success).toBe(false);
  });
});

describe("the report window and holds", () => {
  it(`takes reports for ${REPORT_WINDOW_DAYS} days after the trip`, () => {
    const now = new Date("2026-12-31T12:00:00Z");
    expect(withinReportWindow(new Date(now.getTime() - REPORT_WINDOW_DAYS * 24 * HOUR), now)).toBe(true);
    expect(withinReportWindow(new Date(now.getTime() - REPORT_WINDOW_DAYS * 24 * HOUR - 1), now)).toBe(false);
  });

  it("pauses only on an admin's hold, and says nothing of who reported", () => {
    expect(heldRefusal(0)).toBeNull();
    expect(heldRefusal(2)).toMatch(/paused while our team reviews a report/);
  });
});

describe("the admin's report forms", () => {
  it("will not resolve a report without saying what was found", () => {
    const result = parseResolveForm({ reportId: "r1", outcome: "UPHELD", note: " " });
    expect(result.ok).toBe(false);
    expect(!result.ok && result.errors.note).toBeTruthy();
  });

  it("accepts upheld or not upheld, and nothing else (no way back to open)", () => {
    expect(parseResolveForm({ reportId: "r1", outcome: "NOT_UPHELD", note: "Dashcam shows normal speed." })).toEqual({
      ok: true,
      value: { reportId: "r1", outcome: "NOT_UPHELD", note: "Dashcam shows normal speed." },
    });
    expect(parseResolveForm({ reportId: "r1", outcome: "OPEN", note: "Reopening it" }).ok).toBe(false);
  });

  it("reads a hold as a strict true or false", () => {
    expect(parseHoldForm({ reportId: "r1", hold: "true" })).toEqual({ ok: true, value: { reportId: "r1", hold: true } });
    expect(parseHoldForm({ reportId: "r1", hold: "false" })).toEqual({ ok: true, value: { reportId: "r1", hold: false } });
    expect(parseHoldForm({ reportId: "r1", hold: "yes" }).ok).toBe(false);
  });
});
