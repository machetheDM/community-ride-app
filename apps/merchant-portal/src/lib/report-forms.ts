/**
 * Pure parsers for the admin's report forms (threat model PL-4, ADR 0009):
 * resolving a report, and holding or releasing the reported operator. No
 * database import, so each is unit-tested on its own.
 */

import type { FormResult } from "./event-forms";

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function reportId(value: unknown, errors: Record<string, string>): string {
  const id = text(value);
  if (!id || id.length > 64) errors.reportId = "Which report?";
  return id;
}

export interface ResolveInput {
  reportId: string;
  outcome: "UPHELD" | "NOT_UPHELD";
  note: string;
}

/** A decision on an open report, with the reason: the next admin reads it, and so might a tribunal. */
export function parseResolveForm(input: Record<string, unknown>): FormResult<ResolveInput> {
  const errors: Record<string, string> = {};
  const id = reportId(input.reportId, errors);
  const outcome = text(input.outcome);
  if (outcome !== "UPHELD" && outcome !== "NOT_UPHELD") errors.outcome = "Upheld or not upheld";
  const note = text(input.note);
  if (note.length < 5) errors.note = "Say what was found and what was done";
  if (note.length > 500) errors.note = "At most 500 characters";
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { reportId: id, outcome: outcome as ResolveInput["outcome"], note } };
}

export interface HoldInput {
  reportId: string;
  hold: boolean;
}

/** Hold the reported operator (no new work) while the report is looked into, or release the hold. */
export function parseHoldForm(input: Record<string, unknown>): FormResult<HoldInput> {
  const errors: Record<string, string> = {};
  const id = reportId(input.reportId, errors);
  const hold = text(input.hold);
  if (hold !== "true" && hold !== "false") errors.hold = "Hold or release";
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { reportId: id, hold: hold === "true" } };
}
