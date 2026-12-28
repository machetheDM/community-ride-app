import { recordAuditStrict, type AuditWriter } from "./audit";
import { REFRESH_IDLE_TTL_MS } from "./refresh";
import type { PrismaClient } from "./generated/prisma/index";

/**
 * Nightly pruning (`@ride/db/prune`; ADR 0010, threat model AU-4).
 *
 * Deletes rows that can no longer be used for anything, once a retention period
 * has passed. POPIA s14: personal information is kept no longer than its purpose
 * needs. Each period below is the longest a rule in this codebase can still read
 * the row, plus a margin for looking into a complaint. What a dispute needs
 * later lives in the audit log, which is never pruned here: every sign-in,
 * refresh, reuse and sign-out has its own row there (`auth.*`).
 *
 * Rate counters (`@ride/db/rate-counter`) go once their window has ended, and the times a
 * driver or rider was online after a year.
 *
 * Not pruned, on purpose:
 * - `AuditLog`: the record of who did what. Its retention is a separate decision.
 * - Trips, orders, ledger entries, reports and their GPS points (`RideLocation`,
 *   `DeliveryLocation`): they have no expiry, and a dispute, a safety report or
 *   the fee ledger can need them. How long to keep them is the owner's decision
 *   (AGENTS.md, Open), not a cleanup.
 *
 * Every delete is bounded (`batchSize` rows a statement, `maxBatches` statements
 * a table a run), runs on its own outside any transaction, so no lock is held
 * for long, and is idempotent: a second run finds nothing the first one removed.
 * A run that hits `maxBatches` says so (`complete: false`) and the next night
 * carries on.
 */

const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;

export const PRUNE_RETENTION = {
  /**
   * Sign-in codes, the apps' and the portal's: 48 hours after they were sent. The send cap counts a phone's
   * codes over the last 24 hours (`otp.ts`, SEND_CAP_DAILY) and the lockout over
   * codes that expired in the last 15 minutes, so nothing reads a code after one
   * day. The second day is a margin for looking into an SMS-abuse complaint;
   * after it a phone number with a hash of a dead code has no use.
   */
  otpCodeMs: 2 * DAY_MS,
  /**
   * Refresh tokens: 7 days after they expire, used or not. While a token can
   * still be presented, its row must stay: presenting a used one is what
   * reveals a copied chain and revokes the family (reuse detection). Past its
   * expiry it can never be exchanged; the week keeps the reuse signal for a late
   * replay of a stolen token. A used token is at most 30 days old when it expires.
   */
  refreshTokenMs: 7 * DAY_MS,
  /**
   * Refresh families (one signed-in device): 30 days after the family ended,
   * whether revoked, past its 90-day limit, or idle past the 30-day token limit.
   * A month answers "was I signed out, and why?" from the family itself
   * (`revokedReason`); after that the audit log's `auth.refresh.*` rows do.
   * Deleting a family deletes any of its tokens still left (ON DELETE CASCADE).
   */
  refreshFamilyMs: 30 * DAY_MS,
  /**
   * Rate counters (`@ride/db/rate-counter`): as soon as their window has ended.
   * An ended window is never read again (the next hit starts a new one), and a
   * counter's key can be a client address, so nothing is kept past its use.
   */
  rateCounterMs: 0,
  /**
   * When drivers and riders were online: 12 months, so a month can be compared with the same
   * month a year before. The owner's decision, 28 December 2026 (POPIA s14). It starts long because a
   * shorter period can be set later, while a deleted history cannot be brought back.
   * The privacy policy states it: change both together.
   */
  onlinePeriodMs: 365 * DAY_MS,
} as const;

export interface PruneOptions {
  now?: Date;
  batchSize?: number;
  maxBatches?: number;
}

export interface PruneCounts {
  otpCodes: number;
  portalOtpCodes: number;
  refreshTokens: number;
  refreshFamilies: number;
  rateCounters: number;
  onlinePeriods: number;
}

export interface PruneResult {
  deleted: PruneCounts;
  /** False when a table still had rows due at `maxBatches`; the next run continues. */
  complete: boolean;
  cutoffs: {
    otpCodesBefore: string;
    refreshTokensBefore: string;
    refreshFamiliesEndedBefore: string;
    rateCountersEndedBefore: string;
    onlinePeriodsBefore: string;
  };
}

type Db = Pick<PrismaClient, "$executeRaw"> & AuditWriter;

export const PRUNE_AUDIT_ACTION = "maintenance.prune";

async function deleteInBatches(
  runBatch: () => Promise<number>,
  batchSize: number,
  maxBatches: number
): Promise<{ deleted: number; complete: boolean }> {
  let deleted = 0;
  for (let batch = 0; batch < maxBatches; batch++) {
    const count = await runBatch();
    deleted += count;
    if (count < batchSize) return { deleted, complete: true };
  }
  return { deleted, complete: false };
}

/**
 * Deletes what is past retention, then writes one audit row with the counts.
 *
 * The audit row is written strictly: if it fails, the run fails (the job exits
 * non-zero and Cloud Run reports it), so there is never a night of deletes with
 * no record of them.
 */
export async function pruneExpired(db: Db, options: PruneOptions = {}): Promise<PruneResult> {
  const now = options.now ?? new Date();
  const batchSize = options.batchSize ?? 1000;
  const maxBatches = options.maxBatches ?? 200;
  if (!Number.isInteger(batchSize) || batchSize < 1) throw new Error("batchSize must be a positive integer");
  if (!Number.isInteger(maxBatches) || maxBatches < 1) throw new Error("maxBatches must be a positive integer");

  const otpBefore = new Date(now.getTime() - PRUNE_RETENTION.otpCodeMs);
  const tokenBefore = new Date(now.getTime() - PRUNE_RETENTION.refreshTokenMs);
  const familyBefore = new Date(now.getTime() - PRUNE_RETENTION.refreshFamilyMs);
  // A family whose last exchange is older than the idle limit holds no token
  // that can still be exchanged: it ended when its newest token expired.
  const familyIdleBefore = new Date(familyBefore.getTime() - REFRESH_IDLE_TTL_MS);

  // Tokens first, so the family pass deletes as little as possible by cascade.
  const tokens = await deleteInBatches(
    () => db.$executeRaw`
      DELETE FROM "ride"."RefreshToken" WHERE "id" IN (
        SELECT "id" FROM "ride"."RefreshToken"
        WHERE "expiresAt" < ${tokenBefore}
        LIMIT ${batchSize}
      )`,
    batchSize,
    maxBatches
  );

  const families = await deleteInBatches(
    () => db.$executeRaw`
      DELETE FROM "ride"."RefreshTokenFamily" WHERE "id" IN (
        SELECT "id" FROM "ride"."RefreshTokenFamily"
        WHERE "revokedAt" < ${familyBefore}
           OR "expiresAt" < ${familyBefore}
           OR "lastUsedAt" < ${familyIdleBefore}
        LIMIT ${batchSize}
      )`,
    batchSize,
    maxBatches
  );

  // `expiresAt` as well as `createdAt`, so a code is never deleted while live,
  // whatever OTP_TTL_MS becomes.
  const otps = await deleteInBatches(
    () => db.$executeRaw`
      DELETE FROM "ride"."OtpCode" WHERE "id" IN (
        SELECT "id" FROM "ride"."OtpCode"
        WHERE "createdAt" < ${otpBefore}
          AND "expiresAt" < ${now}
        LIMIT ${batchSize}
      )`,
    batchSize,
    maxBatches
  );

  const portalOtps = await deleteInBatches(
    () => db.$executeRaw`
      DELETE FROM "ride"."PortalOtpCode" WHERE "id" IN (
        SELECT "id" FROM "ride"."PortalOtpCode"
        WHERE "createdAt" < ${otpBefore}
          AND "expiresAt" < ${now}
        LIMIT ${batchSize}
      )`,
    batchSize,
    maxBatches
  );

  // One statement, not batched: the table holds one row per caller a limit has
  // seen, reset in place, so it stays small, and the prune's role may read only
  // "resetAt" (migration 9h_rate_counters), never the key a batch would select by.
  const counterBefore = new Date(now.getTime() - PRUNE_RETENTION.rateCounterMs);
  const counters = await db.$executeRaw`
    DELETE FROM "ride"."RateCounter" WHERE "resetAt" < ${counterBefore}`;

  const onlineBefore = new Date(now.getTime() - PRUNE_RETENTION.onlinePeriodMs);
  const online = await deleteInBatches(
    () => db.$executeRaw`
      DELETE FROM "ride"."OnlinePeriod" WHERE "id" IN (
        SELECT "id" FROM "ride"."OnlinePeriod"
        WHERE "lastSeenAt" < ${onlineBefore}
        LIMIT ${batchSize}
      )`,
    batchSize,
    maxBatches
  );

  const result: PruneResult = {
    deleted: {
      otpCodes: otps.deleted,
      portalOtpCodes: portalOtps.deleted,
      refreshTokens: tokens.deleted,
      refreshFamilies: families.deleted,
      rateCounters: counters,
      onlinePeriods: online.deleted,
    },
    complete: tokens.complete && families.complete && otps.complete && portalOtps.complete && online.complete,
    cutoffs: {
      otpCodesBefore: otpBefore.toISOString(),
      refreshTokensBefore: tokenBefore.toISOString(),
      refreshFamiliesEndedBefore: familyBefore.toISOString(),
      rateCountersEndedBefore: counterBefore.toISOString(),
      onlinePeriodsBefore: onlineBefore.toISOString(),
    },
  };

  await recordAuditStrict(db, {
    actorUserId: null,
    actorRole: "system",
    action: PRUNE_AUDIT_ACTION,
    entityType: "Maintenance",
    entityId: null,
    detail: {
      deleted: { ...result.deleted },
      complete: result.complete,
      cutoffs: { ...result.cutoffs },
      retentionDays: {
        otpCodes: PRUNE_RETENTION.otpCodeMs / DAY_MS,
        refreshTokens: PRUNE_RETENTION.refreshTokenMs / DAY_MS,
        refreshFamilies: PRUNE_RETENTION.refreshFamilyMs / DAY_MS,
        rateCounters: PRUNE_RETENTION.rateCounterMs / DAY_MS,
        onlinePeriods: PRUNE_RETENTION.onlinePeriodMs / DAY_MS,
      },
      batchSize,
      maxBatches,
    },
  });

  return result;
}
