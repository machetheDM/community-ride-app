import { randomBytes } from "node:crypto";
import { keyedHash } from "./crypto";
import type { PrismaClient, RefreshRevokeReason, UserRole } from "./generated/prisma/index";

/**
 * Refresh tokens for the mobile apps (`@ride/db/refresh`; ADR 0010, threat model AU-4).
 *
 * The apps hold a 15-minute access token (`apps/api/src/lib/auth.ts`) and one of
 * these. A refresh token is:
 *
 * - **Opaque**: 256 random bits, meaningless without the database.
 * - **Stored only as a keyed hash** (HMAC-SHA256 under `REFRESH_TOKEN_HASH_KEY`). A
 *   copy of the table cannot be replayed; the key lives in Secret Manager, not in it.
 * - **Rotated on every use**: an exchange marks the presented token used and issues
 *   the next one in the same family, as a conditional write on `usedAt IS NULL`.
 * - **Reuse-detecting**: presenting a token that was already exchanged revokes its
 *   whole family. Two holders of one chain means one of them copied it, and the
 *   server cannot tell which, so both are signed out and the genuine one signs in
 *   again by SMS.
 * - **Revocable**: sign out (one family), sign out everywhere (every family, plus
 *   the `tokenVersion` bump that also ends access tokens and portal sessions), and
 *   suspension (`isActive` is read at every exchange, and the family is revoked).
 *
 * A family ends 90 days after sign-in whatever happens, and a token 30 days after
 * it was issued if the phone never comes back. Pure rules over a Prisma client;
 * the HTTP status, the audit row and the access token are the route's business.
 */

export const REFRESH_TOKEN_HASH_KEY = "REFRESH_TOKEN_HASH_KEY";

const DAY_MS = 24 * 60 * 60_000;
/** A token not exchanged within this long expires: a phone left in a drawer signs in again. */
export const REFRESH_IDLE_TTL_MS = 30 * DAY_MS;
/** A family ends this long after sign-in, however often it is refreshed. */
export const REFRESH_FAMILY_TTL_MS = 90 * DAY_MS;

/**
 * `rt1_` then 32 random bytes in base64url. The prefix lets a secret scanner or a
 * log filter recognise one, and the digit lets the format change later without
 * guessing what an old token is.
 */
const TOKEN_PREFIX = "rt1_";
const TOKEN_PATTERN = /^rt1_[A-Za-z0-9_-]{43}$/;

export function newRefreshToken(): string {
  return TOKEN_PREFIX + randomBytes(32).toString("base64url");
}

export function isRefreshTokenShape(value: unknown): value is string {
  return typeof value === "string" && TOKEN_PATTERN.test(value);
}

export function hashRefreshToken(token: string): string {
  return keyedHash(token, REFRESH_TOKEN_HASH_KEY);
}

function tokenExpiry(now: Date, familyExpiresAt: Date): Date {
  return new Date(Math.min(now.getTime() + REFRESH_IDLE_TTL_MS, familyExpiresAt.getTime()));
}

/** What a route needs from the database client. Transactions are interactive, one query at a time. */
type Db = Pick<PrismaClient, "refreshTokenFamily" | "refreshToken" | "user" | "$transaction">;
type Tx = Pick<PrismaClient, "refreshTokenFamily" | "refreshToken" | "user">;

export interface IssuedRefreshToken {
  token: string;
  familyId: string;
  expiresAt: Date;
}

/** Starts a family at sign-in. One statement: the family and its first token together. */
export async function issueRefreshFamily(
  db: Pick<PrismaClient, "refreshTokenFamily">,
  user: { id: string; tokenVersion: number },
  now: Date = new Date()
): Promise<IssuedRefreshToken> {
  const token = newRefreshToken();
  const familyExpiresAt = new Date(now.getTime() + REFRESH_FAMILY_TTL_MS);
  const expiresAt = tokenExpiry(now, familyExpiresAt);
  const family = await db.refreshTokenFamily.create({
    data: {
      userId: user.id,
      tokenVersion: user.tokenVersion,
      createdAt: now,
      lastUsedAt: now,
      expiresAt: familyExpiresAt,
      tokens: { create: { tokenHash: hashRefreshToken(token), createdAt: now, expiresAt } },
    },
    select: { id: true },
  });
  return { token, familyId: family.id, expiresAt };
}

export type RefreshFailure =
  /** Not a refresh token at all. */
  | "malformed"
  /** Well formed, but no such token. */
  | "unknown"
  /** The family was already revoked: signed out, or revoked for reuse earlier. */
  | "revoked"
  /** Already exchanged once. The family has now been revoked. */
  | "reuse"
  /** Past its idle limit or its family's absolute limit. */
  | "expired"
  /** The account is suspended. The family has now been revoked. */
  | "inactive"
  /** The user signed out everywhere since this family began. The family has now been revoked. */
  | "version";

export interface RefreshedUser {
  id: string;
  phone: string;
  name: string;
  avatar: string | null;
  role: UserRole;
  tokenVersion: number;
}

export type RotateResult =
  | { ok: true; token: string; expiresAt: Date; familyId: string; user: RefreshedUser }
  | { ok: false; reason: RefreshFailure; familyId?: string; user?: { id: string; role: UserRole } };

async function revokeFamilyIn(tx: Pick<PrismaClient, "refreshTokenFamily">, familyId: string, reason: RefreshRevokeReason, now: Date): Promise<number> {
  // Conditional on the family still being live, so the first reason recorded stands.
  const { count } = await tx.refreshTokenFamily.updateMany({
    where: { id: familyId, revokedAt: null },
    data: { revokedAt: now, revokedReason: reason },
  });
  return count;
}

/**
 * Exchanges a refresh token for the next one in its family.
 *
 * Runs in one transaction, and returns rather than throws on every refusal, so a
 * revocation made on the way (reuse, suspension) commits. The claim on the
 * presented token is a conditional write on `usedAt IS NULL`: of two concurrent
 * exchanges of one token, Postgres lets exactly one through, and the other is
 * treated as the reuse it is.
 */
export async function rotateRefreshToken(db: Db, presented: unknown, now: Date = new Date()): Promise<RotateResult> {
  if (!isRefreshTokenShape(presented)) return { ok: false, reason: "malformed" };
  const tokenHash = hashRefreshToken(presented);

  return db.$transaction(async (tx) => {
    const row = await tx.refreshToken.findUnique({
      where: { tokenHash },
      select: {
        id: true,
        usedAt: true,
        expiresAt: true,
        family: {
          select: {
            id: true,
            revokedAt: true,
            expiresAt: true,
            tokenVersion: true,
            user: {
              select: { id: true, phone: true, name: true, avatar: true, role: true, isActive: true, tokenVersion: true },
            },
          },
        },
      },
    });
    if (!row) return { ok: false, reason: "unknown" } as const;

    const { family } = row;
    const { user } = family;
    const who = { familyId: family.id, user: { id: user.id, role: user.role } };

    if (family.revokedAt) return { ok: false, reason: "revoked", ...who } as const;

    if (row.usedAt) {
      await revokeFamilyIn(tx, family.id, "REUSE", now);
      return { ok: false, reason: "reuse", ...who } as const;
    }
    if (!user.isActive) {
      await revokeFamilyIn(tx, family.id, "INACTIVE", now);
      return { ok: false, reason: "inactive", ...who } as const;
    }
    if (user.tokenVersion !== family.tokenVersion) {
      await revokeFamilyIn(tx, family.id, "VERSION", now);
      return { ok: false, reason: "version", ...who } as const;
    }
    if (row.expiresAt <= now || family.expiresAt <= now) return { ok: false, reason: "expired", ...who } as const;

    const claimed = await tx.refreshToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: now } });
    if (claimed.count !== 1) {
      // Another exchange of this very token committed between our read and our
      // write. One token, two presenters: reuse.
      await revokeFamilyIn(tx, family.id, "REUSE", now);
      return { ok: false, reason: "reuse", ...who } as const;
    }

    const token = newRefreshToken();
    const expiresAt = tokenExpiry(now, family.expiresAt);
    await tx.refreshToken.create({ data: { familyId: family.id, tokenHash: hashRefreshToken(token), createdAt: now, expiresAt } });
    await tx.refreshTokenFamily.update({ where: { id: family.id }, data: { lastUsedAt: now } });

    const current: RefreshedUser = {
      id: user.id,
      phone: user.phone,
      name: user.name,
      avatar: user.avatar,
      role: user.role,
      tokenVersion: user.tokenVersion,
    };
    return { ok: true, token, expiresAt, familyId: family.id, user: current } as const;
  });
}

/**
 * Sign out on this device: revokes the family the presented token belongs to.
 *
 * Holding the token is the authority, the same as for an exchange, so this needs
 * no access token (which may well have expired by the time someone taps "Sign
 * out"). Returns who was signed out, or null when there was nothing live to revoke.
 */
export async function revokeRefreshFamilyOf(
  db: Pick<PrismaClient, "refreshToken" | "refreshTokenFamily">,
  presented: unknown,
  now: Date = new Date()
): Promise<{ familyId: string; userId: string } | null> {
  if (!isRefreshTokenShape(presented)) return null;
  const row = await db.refreshToken.findUnique({
    where: { tokenHash: hashRefreshToken(presented) },
    select: { family: { select: { id: true, userId: true } } },
  });
  if (!row) return null;
  const count = await revokeFamilyIn(db, row.family.id, "SIGN_OUT", now);
  return count === 1 ? { familyId: row.family.id, userId: row.family.userId } : null;
}

/**
 * Sign out everywhere: bumps `tokenVersion` (ending every access token and portal
 * session at their next request) and revokes every live refresh family, in one
 * transaction. The bump alone would already make each family's next exchange
 * fail; the explicit revocation is what makes the record say so.
 */
export async function signOutEverywhere(
  db: Pick<PrismaClient, "$transaction">,
  userId: string,
  now: Date = new Date()
): Promise<{ tokenVersion: number; familiesRevoked: number }> {
  return db.$transaction((tx) => signOutEverywhereIn(tx, userId, now));
}

/** The same, inside the caller's transaction, when it must stand or fall with a change of role. */
export async function signOutEverywhereIn(
  tx: Pick<PrismaClient, "user" | "refreshTokenFamily">,
  userId: string,
  now: Date = new Date()
): Promise<{ tokenVersion: number; familiesRevoked: number }> {
  const { tokenVersion } = await tx.user.update({
    where: { id: userId },
    data: { tokenVersion: { increment: 1 } },
    select: { tokenVersion: true },
  });
  const { count } = await tx.refreshTokenFamily.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: now, revokedReason: "SIGN_OUT_EVERYWHERE" },
  });
  return { tokenVersion, familiesRevoked: count };
}
