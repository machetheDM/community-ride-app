import { afterAll, beforeAll, describe, expect, it } from "@jest/globals";
import { randomBytes } from "node:crypto";
import { PRUNE_AUDIT_ACTION, PRUNE_RETENTION, pruneExpired } from "@ride/db/prune";
import { createUser, fakePhone, prisma } from "./helpers";

/**
 * The nightly prune (packages/db/src/prune.ts, ADR 0010), against Postgres, where
 * the batched deletes, the cascade and the timestamp comparisons are real.
 *
 * Each boundary is tested one hour either side, so a time-zone slip in how the
 * cutoffs reach the database (two hours, at SAST) fails a test rather than
 * passing quietly. Rows are checked by id: other files share this database.
 */

afterAll(async () => {
  await prisma.$disconnect();
});

const HOUR = 60 * 60_000;
const DAY = 24 * HOUR;
const NOW = new Date();
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const ahead = (ms: number) => new Date(NOW.getTime() + ms);

let tagCounter = 0;
const hash = () => `prune-test-${randomBytes(16).toString("hex")}-${tagCounter++}`;

async function otp(createdAt: Date, expiresAt: Date, used = true) {
  const row = await prisma.otpCode.create({
    data: { phone: fakePhone(), codeHash: hash(), createdAt, expiresAt, used },
    select: { id: true },
  });
  return row.id;
}

async function portalOtp(createdAt: Date, expiresAt: Date) {
  const row = await prisma.portalOtpCode.create({
    data: { phone: fakePhone(), codeHash: hash(), createdAt, expiresAt },
    select: { id: true },
  });
  return row.id;
}
const portalOtpExists = async (id: string) => (await prisma.portalOtpCode.count({ where: { id } })) === 1;

async function family(userId: string, f: { createdAt?: Date; expiresAt?: Date; lastUsedAt?: Date; revokedAt?: Date | null }) {
  const row = await prisma.refreshTokenFamily.create({
    data: {
      userId,
      tokenVersion: 0,
      createdAt: f.createdAt ?? ago(DAY),
      expiresAt: f.expiresAt ?? ahead(80 * DAY),
      lastUsedAt: f.lastUsedAt ?? ago(HOUR),
      revokedAt: f.revokedAt ?? null,
      revokedReason: f.revokedAt ? "SIGN_OUT" : null,
    },
    select: { id: true },
  });
  return row.id;
}

async function token(familyId: string, expiresAt: Date, usedAt: Date | null = null) {
  const row = await prisma.refreshToken.create({
    data: { familyId, tokenHash: hash(), createdAt: new Date(expiresAt.getTime() - 30 * DAY), expiresAt, usedAt },
    select: { id: true },
  });
  return row.id;
}

const otpExists = async (id: string) => (await prisma.otpCode.count({ where: { id } })) === 1;
const tokenExists = async (id: string) => (await prisma.refreshToken.count({ where: { id } })) === 1;
const familyExists = async (id: string) => (await prisma.refreshTokenFamily.count({ where: { id } })) === 1;

async function counter(resetAt: Date) {
  const key = hash();
  await prisma.rateCounter.create({ data: { scope: "prune.test", key, count: 3, resetAt } });
  return key;
}
async function online(userId: string, lastSeenAt: Date, endedAt: Date | null) {
  const id = hash();
  await prisma.onlinePeriod.create({
    data: { id, userId, kind: "DRIVER", startedAt: new Date(lastSeenAt.getTime() - HOUR), lastSeenAt, endedAt },
  });
  return id;
}
const onlineExists = async (id: string) => (await prisma.onlinePeriod.count({ where: { id } })) === 1;

const counterExists = async (key: string) => (await prisma.rateCounter.count({ where: { scope: "prune.test", key } })) === 1;

describe("prune: retention boundaries", () => {
  const ids: Record<string, string> = {};
  let auditBefore = 0;
  let result: Awaited<ReturnType<typeof pruneExpired>>;

  beforeAll(async () => {
    const user = await createUser();

    // Sign-in codes: 48 hours after they were sent.
    ids.otpPast = await otp(ago(PRUNE_RETENTION.otpCodeMs + HOUR), ago(PRUNE_RETENTION.otpCodeMs + HOUR - 10 * 60_000));
    ids.otpInside = await otp(ago(PRUNE_RETENTION.otpCodeMs - HOUR), ago(PRUNE_RETENTION.otpCodeMs - HOUR - 10 * 60_000));
    ids.otpUnusedPast = await otp(ago(3 * DAY), ago(3 * DAY - 10 * 60_000), false);
    // Old by creation but somehow still live: never deleted while it can be used.
    ids.otpOldButLive = await otp(ago(3 * DAY), ahead(HOUR), false);
    ids.otpFresh = await otp(ago(5 * 60_000), ahead(5 * 60_000), false);

    // The portal's own codes, by the same rule.
    ids.portalPast = await portalOtp(ago(PRUNE_RETENTION.otpCodeMs + HOUR), ago(PRUNE_RETENTION.otpCodeMs + HOUR - 10 * 60_000));
    ids.portalInside = await portalOtp(ago(PRUNE_RETENTION.otpCodeMs - HOUR), ago(PRUNE_RETENTION.otpCodeMs - HOUR - 10 * 60_000));
    ids.portalOldButLive = await portalOtp(ago(3 * DAY), ahead(HOUR));

    // Tokens in a live family: a week after their expiry, used or not.
    const live = await family(user.userId, {});
    ids.liveFamily = live;
    ids.tokenUsedPast = await token(live, ago(PRUNE_RETENTION.refreshTokenMs + HOUR), ago(40 * DAY));
    ids.tokenUnusedPast = await token(live, ago(PRUNE_RETENTION.refreshTokenMs + HOUR));
    ids.tokenUsedInside = await token(live, ago(PRUNE_RETENTION.refreshTokenMs - HOUR), ago(30 * DAY));
    // Used but not yet expired: the reuse-detection evidence. Must stay.
    ids.tokenUsedLive = await token(live, ahead(20 * DAY), ago(HOUR));
    ids.tokenCurrent = await token(live, ahead(29 * DAY));

    // Families: 30 days after they ended, however they ended.
    ids.revokedPast = await family(user.userId, { revokedAt: ago(PRUNE_RETENTION.refreshFamilyMs + HOUR) });
    // A token that is not itself due goes with its family (ON DELETE CASCADE).
    ids.tokenInRevokedFamily = await token(ids.revokedPast, ahead(10 * DAY));
    ids.revokedInside = await family(user.userId, { revokedAt: ago(PRUNE_RETENTION.refreshFamilyMs - HOUR) });
    ids.expiredPast = await family(user.userId, {
      createdAt: ago(121 * DAY),
      expiresAt: ago(PRUNE_RETENTION.refreshFamilyMs + HOUR),
      lastUsedAt: ago(PRUNE_RETENTION.refreshFamilyMs + 2 * HOUR),
    });
    ids.expiredInside = await family(user.userId, {
      createdAt: ago(119 * DAY),
      expiresAt: ago(PRUNE_RETENTION.refreshFamilyMs - HOUR),
      lastUsedAt: ago(PRUNE_RETENTION.refreshFamilyMs),
    });
    // Idle: last exchanged more than 30 days (the token limit) plus 30 days ago.
    ids.idlePast = await family(user.userId, { lastUsedAt: ago(60 * DAY + HOUR), expiresAt: ahead(20 * DAY) });
    ids.idleInside = await family(user.userId, { lastUsedAt: ago(60 * DAY - HOUR), expiresAt: ahead(20 * DAY) });

    // Rate counters: as soon as their window has ended.
    ids.counterEnded = await counter(ago(HOUR));
    ids.counterLive = await counter(ahead(HOUR));

    // Online times: a year after the app was last heard from, closed or never closed.
    const [past, inside] = [ago(PRUNE_RETENTION.onlinePeriodMs + HOUR), ago(PRUNE_RETENTION.onlinePeriodMs - HOUR)];
    ids.onlinePast = await online(user.userId, past, past);
    ids.onlineNeverClosed = await online(user.userId, past, null);
    ids.onlineInside = await online(user.userId, inside, inside);

    auditBefore = await prisma.auditLog.count({ where: { action: PRUNE_AUDIT_ACTION } });
    result = await pruneExpired(prisma, { now: NOW });
  });

  it("deletes online times past a year and keeps the rest", async () => {
    expect(await onlineExists(ids.onlinePast)).toBe(false);
    expect(await onlineExists(ids.onlineNeverClosed)).toBe(false);
    expect(await onlineExists(ids.onlineInside)).toBe(true);
  });

  it("deletes sign-in codes past 48 hours and keeps the rest", async () => {
    expect(await otpExists(ids.otpPast)).toBe(false);
    expect(await otpExists(ids.otpUnusedPast)).toBe(false);
    expect(await otpExists(ids.otpInside)).toBe(true);
    expect(await otpExists(ids.otpOldButLive)).toBe(true);
    expect(await otpExists(ids.otpFresh)).toBe(true);
  });

  it("does the same with the portal's codes", async () => {
    expect(await portalOtpExists(ids.portalPast)).toBe(false);
    expect(await portalOtpExists(ids.portalInside)).toBe(true);
    expect(await portalOtpExists(ids.portalOldButLive)).toBe(true);
    expect(result.deleted.portalOtpCodes).toBeGreaterThanOrEqual(1);
  });

  it("deletes refresh tokens a week past expiry, and keeps used tokens that can still be replayed", async () => {
    expect(await tokenExists(ids.tokenUsedPast)).toBe(false);
    expect(await tokenExists(ids.tokenUnusedPast)).toBe(false);
    expect(await tokenExists(ids.tokenUsedInside)).toBe(true);
    expect(await tokenExists(ids.tokenUsedLive)).toBe(true);
    expect(await tokenExists(ids.tokenCurrent)).toBe(true);
    expect(await familyExists(ids.liveFamily)).toBe(true);
  });

  it("deletes families 30 days after they were revoked, expired or went idle, with their tokens", async () => {
    expect(await familyExists(ids.revokedPast)).toBe(false);
    expect(await tokenExists(ids.tokenInRevokedFamily)).toBe(false);
    expect(await familyExists(ids.expiredPast)).toBe(false);
    expect(await familyExists(ids.idlePast)).toBe(false);

    expect(await familyExists(ids.revokedInside)).toBe(true);
    expect(await familyExists(ids.expiredInside)).toBe(true);
    expect(await familyExists(ids.idleInside)).toBe(true);
  });

  it("deletes rate counters whose window has ended, and keeps live ones", async () => {
    expect(await counterExists(ids.counterEnded)).toBe(false);
    expect(await counterExists(ids.counterLive)).toBe(true);
  });

  it("writes one audit row for the run, with the counts", async () => {
    const rows = await prisma.auditLog.findMany({ where: { action: PRUNE_AUDIT_ACTION }, orderBy: { createdAt: "desc" } });
    expect(rows).toHaveLength(auditBefore + 1);
    const detail = rows[0].detail as { deleted: Record<string, number>; complete: boolean; retentionDays: Record<string, number> };
    expect(rows[0].actorRole).toBe("system");
    expect(rows[0].entityType).toBe("Maintenance");
    expect(detail.deleted).toEqual(result.deleted);
    expect(detail.complete).toBe(true);
    expect(detail.retentionDays).toEqual({ otpCodes: 2, refreshTokens: 7, refreshFamilies: 30, rateCounters: 0, onlinePeriods: 365 });
    // Ours at least; other files' rows may also have been due.
    expect(result.deleted.otpCodes).toBeGreaterThanOrEqual(2);
    expect(result.deleted.refreshTokens).toBeGreaterThanOrEqual(2);
    expect(result.deleted.refreshFamilies).toBeGreaterThanOrEqual(3);
    expect(result.deleted.rateCounters).toBeGreaterThanOrEqual(1);
  });

  it("is idempotent: a second run deletes nothing and is still recorded", async () => {
    const again = await pruneExpired(prisma, { now: NOW });
    expect(again.deleted).toEqual({ otpCodes: 0, portalOtpCodes: 0, refreshTokens: 0, refreshFamilies: 0, rateCounters: 0, onlinePeriods: 0 });
    expect(again.complete).toBe(true);
    expect(await prisma.auditLog.count({ where: { action: PRUNE_AUDIT_ACTION } })).toBe(auditBefore + 2);
  });
});

describe("prune: bounded batches", () => {
  it("stops at maxBatches, says the run is incomplete, and the next run carries on", async () => {
    const created: string[] = [];
    for (let i = 0; i < 5; i++) created.push(await otp(ago(5 * DAY), ago(5 * DAY - 10 * 60_000)));

    const first = await pruneExpired(prisma, { now: NOW, batchSize: 2, maxBatches: 1 });
    expect(first.deleted.otpCodes).toBe(2);
    expect(first.complete).toBe(false);

    const second = await pruneExpired(prisma, { now: NOW, batchSize: 2, maxBatches: 10 });
    expect(second.complete).toBe(true);
    expect(second.deleted.otpCodes).toBeGreaterThanOrEqual(3);
    for (const id of created) expect(await otpExists(id)).toBe(false);
  });

  it("refuses a batch size that would delete without a bound", async () => {
    await expect(pruneExpired(prisma, { now: NOW, batchSize: 0 })).rejects.toThrow("batchSize");
  });
});
