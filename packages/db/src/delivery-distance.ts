import type { Prisma } from "./generated/prisma/index";
import { recordAuditStrict } from "./audit";

/** What a delivery costs past the first kilometres, and how far one goes. Straight-line kilometres. */
export interface DistanceSteps {
  /** No extra up to here. */
  freeKm: number;
  /** Added once per order for each further km, or part of one. Two decimals. */
  feePerKm: string;
  /** No delivery past here. */
  maxKm: number;
}

/** The owner's amounts, 30 December 2026. */
export const DEFAULT_DISTANCE: DistanceSteps = { freeKm: 3, feePerKm: "5.00", maxKm: 6 };

export async function loadDistanceSteps(db: Pick<Prisma.TransactionClient, "deliveryDistance">): Promise<DistanceSteps> {
  const row = await db.deliveryDistance.findUnique({ where: { id: "default" }, select: { freeKm: true, feePerKm: true, maxKm: true } });
  return row ? { freeKm: row.freeKm, feePerKm: row.feePerKm.toFixed(2), maxKm: row.maxKm } : DEFAULT_DISTANCE;
}

export type DistanceForm = { ok: true; value: DistanceSteps } | { ok: false; errors: Record<string, string> };

export function parseDistanceForm(input: { freeKm: string; feePerKm: string; maxKm: string }): DistanceForm {
  const errors: Record<string, string> = {};
  const km = (text: string) => (/^\d{1,2}([.,]\d)?$/.test(text.trim()) ? Number(text.trim().replace(",", ".")) : NaN);
  const freeKm = km(input.freeKm);
  const maxKm = km(input.maxKm);
  const fee = /^\d{1,3}([.,]\d{1,2})?$/.test(input.feePerKm.trim()) ? Number(input.feePerKm.trim().replace(",", ".")) : NaN;
  if (!(freeKm >= 0 && freeKm <= 30)) errors.freeKm = "In km, 0 to 30, such as 3";
  if (!(maxKm > 0 && maxKm <= 30)) errors.maxKm = "In km, up to 30, such as 6";
  else if (freeKm > maxKm) errors.maxKm = "Not less than the distance with no extra";
  if (!(fee >= 0 && fee <= 100)) errors.feePerKm = "In rands, 0 to 100, such as 5";
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, value: { freeKm, maxKm, feePerKm: fee.toFixed(2) } };
}

/** Saves the settings with the old and new values in the audit row. Orders already placed keep their fee. */
export async function saveDistanceSteps(
  tx: Prisma.TransactionClient,
  to: DistanceSteps,
  actor: { userId: string; role: string; ip?: string }
): Promise<void> {
  const from = await loadDistanceSteps(tx);
  await tx.deliveryDistance.update({ where: { id: "default" }, data: { ...to, updatedById: actor.userId, updatedAt: new Date() } });
  await recordAuditStrict(tx, {
    actorUserId: actor.userId, actorRole: actor.role, ip: actor.ip,
    action: "delivery.distance.update", entityType: "DeliveryDistance", entityId: "default", detail: { from: { ...from }, to: { ...to } },
  });
}
