import { afterAll, describe, expect, it } from "@jest/globals";
import { NextRequest } from "next/server";
import jwt from "jsonwebtoken";
import { hashRefreshToken, issueRefreshFamily } from "@ride/db/refresh";
import { POST as refreshRoute } from "@/app/api/auth/refresh/route";
import { POST as logoutRoute } from "@/app/api/auth/logout/route";
import { POST as logoutAllRoute } from "@/app/api/auth/logout-all/route";
import { GET as listRides } from "@/app/api/rides/route";
import { call, createUser, data, prisma, type TestUser } from "./helpers";

/**
 * Threat model AU-4 (ADR 0010): short access tokens and rotating refresh tokens,
 * against Postgres, where the conditional writes and the transaction are real.
 *
 * Every test here fails on the code before ADR 0010: there was no refresh or
 * logout route, and a 30-day access token was accepted for 30 days.
 */

afterAll(async () => {
  await prisma.$disconnect();
});

const SECRET = () => process.env.JWT_SECRET!;
const ISSUER = { algorithm: "HS256" as const, issuer: "community-ride-api", audience: "community-ride-apps" };

function post(path: string, body: unknown, accessToken?: string): NextRequest {
  return new NextRequest(`http://localhost${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(accessToken ? { authorization: `Bearer ${accessToken}` } : {}),
    },
    body: JSON.stringify(body),
  });
}

function getRides(accessToken: string): NextRequest {
  return new NextRequest("http://localhost/api/rides", { headers: { authorization: `Bearer ${accessToken}` } });
}

const refresh = (refreshToken: string) => call(refreshRoute, post("/api/auth/refresh", { refreshToken }));
const logout = (refreshToken: string) => call(logoutRoute, post("/api/auth/logout", { refreshToken }));

/** Signs in the way verify-otp does once the code is right: one new family. */
async function signIn(user: TestUser): Promise<{ refreshToken: string; familyId: string }> {
  const row = await prisma.user.findUniqueOrThrow({ where: { id: user.userId }, select: { tokenVersion: true } });
  const issued = await issueRefreshFamily(prisma, { id: user.userId, tokenVersion: row.tokenVersion });
  return { refreshToken: issued.token, familyId: issued.familyId };
}

async function family(id: string) {
  return prisma.refreshTokenFamily.findUniqueOrThrow({ where: { id } });
}

describe("AU-4: access tokens last fifteen minutes", () => {
  it("refuses an access token issued sixteen minutes ago, whatever its exp says, and accepts a fresh one", async () => {
    const user = await createUser();
    const claims = { typ: "access", userId: user.userId, phone: user.phone, role: user.role, tokenVersion: 0 };
    const now = Math.floor(Date.now() / 1000);

    const fresh = jwt.sign(claims, SECRET(), { ...ISSUER, expiresIn: 900 });
    expect((await call(listRides, getRides(fresh))).status).toBe(200);

    // The shape of a pre-0010 token: signed for 30 days. Accepted by the old code.
    const oldEnough = jwt.sign({ ...claims, iat: now - 16 * 60 }, SECRET(), { ...ISSUER, expiresIn: "30d" });
    expect((await call(listRides, getRides(oldEnough))).status).toBe(401);

    const expired = jwt.sign({ ...claims, iat: now - 20 * 60, exp: now - 5 * 60 }, SECRET(), ISSUER);
    expect((await call(listRides, getRides(expired))).status).toBe(401);
  });

  it("refuses a 30-day token of the shape issued before refresh tokens, even one minute old", async () => {
    const user = await createUser();
    const legacy = jwt.sign({ userId: user.userId, phone: user.phone, role: user.role, tokenVersion: 0 }, SECRET(), {
      ...ISSUER,
      expiresIn: "30d",
    });
    expect((await call(listRides, getRides(legacy))).status).toBe(401);
  });
});

describe("AU-4: refresh tokens rotate, and a reused one revokes its family", () => {
  it("exchanges a refresh token for a working access token and a new refresh token, storing only hashes", async () => {
    const user = await createUser();
    const { refreshToken, familyId } = await signIn(user);

    const res = await refresh(refreshToken);
    expect(res.status).toBe(200);
    const body = data(res) as { token: string; refreshToken: string; expiresIn: number; user: { id: string } };
    expect(body.expiresIn).toBe(900);
    expect(body.user.id).toBe(user.userId);
    expect(body.refreshToken).not.toBe(refreshToken);
    expect((await call(listRides, getRides(body.token))).status).toBe(200);

    const rows = await prisma.refreshToken.findMany({ where: { familyId }, orderBy: { createdAt: "asc" } });
    expect(rows).toHaveLength(2);
    expect(rows[0].usedAt).not.toBeNull();
    expect(rows[1].usedAt).toBeNull();
    expect(rows.map((r) => r.tokenHash)).toEqual([hashRefreshToken(refreshToken), hashRefreshToken(body.refreshToken)]);
    expect(JSON.stringify(rows)).not.toContain(refreshToken);
    expect(JSON.stringify(rows)).not.toContain(body.refreshToken);

    const audit = await prisma.auditLog.findMany({ where: { entityId: familyId } });
    expect(audit.map((a) => a.action)).toContain("auth.refresh.ok");
  });

  it("refuses a rotated refresh token, and that reuse revokes the whole family, the newest token included", async () => {
    const user = await createUser();
    const { refreshToken: first, familyId } = await signIn(user);
    const second = (data(await refresh(first)) as { refreshToken: string }).refreshToken;

    // Someone presents the token that was already exchanged: the thief, or the
    // owner after the thief. The server cannot tell which.
    const replay = await refresh(first);
    expect(replay.status).toBe(401);
    expect(replay.body).not.toHaveProperty("data");

    const revoked = await family(familyId);
    expect(revoked.revokedAt).not.toBeNull();
    expect(revoked.revokedReason).toBe("REUSE");

    // The genuine holder's newer token goes with it.
    expect((await refresh(second)).status).toBe(401);

    const actions = (await prisma.auditLog.findMany({ where: { entityId: familyId } })).map((a) => a.action);
    expect(actions).toContain("auth.refresh.reuse");
  });

  it("lets exactly one of two simultaneous exchanges of one token through, and treats the other as reuse", async () => {
    const user = await createUser();
    const { refreshToken, familyId } = await signIn(user);

    const results = await Promise.all([refresh(refreshToken), refresh(refreshToken)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 401]);
    expect((await family(familyId)).revokedReason).toBe("REUSE");

    const winner = results.find((r) => r.status === 200)!;
    expect((await refresh((data(winner) as { refreshToken: string }).refreshToken)).status).toBe(401);
  });

  it("refuses an unknown, a malformed and an expired refresh token with one message", async () => {
    const user = await createUser();
    const { refreshToken, familyId } = await signIn(user);
    await prisma.refreshToken.updateMany({ where: { familyId }, data: { expiresAt: new Date(Date.now() - 1000) } });

    const unknown = await refresh(`rt1_${"A".repeat(43)}`);
    const malformed = await refresh("not-a-refresh-token");
    const expired = await refresh(refreshToken);
    expect([unknown.status, malformed.status, expired.status]).toEqual([401, 401, 401]);
    expect(new Set([unknown.body.error, malformed.body.error, expired.body.error]).size).toBe(1);
  });

  it("refuses a family past its absolute end, however recently its token was issued", async () => {
    const user = await createUser();
    const { refreshToken, familyId } = await signIn(user);
    await prisma.refreshTokenFamily.update({ where: { id: familyId }, data: { expiresAt: new Date(Date.now() - 1000) } });
    expect((await refresh(refreshToken)).status).toBe(401);
  });
});

describe("AU-4: refresh tokens are revocable", () => {
  it("sign out revokes this device's family and leaves the user's other devices signed in", async () => {
    const user = await createUser();
    const phone = await signIn(user);
    const tablet = await signIn(user);

    const res = await logout(phone.refreshToken);
    expect(res.status).toBe(200);
    expect((await family(phone.familyId)).revokedReason).toBe("SIGN_OUT");
    expect((await refresh(phone.refreshToken)).status).toBe(401);
    expect((await refresh(tablet.refreshToken)).status).toBe(200);

    // Signing out twice, or with a token that never existed, says the same thing.
    expect((await logout(phone.refreshToken)).status).toBe(200);
    expect((await logout(`rt1_${"B".repeat(43)}`)).status).toBe(200);
  });

  it("sign out everywhere revokes every family and every access token the user holds", async () => {
    const user = await createUser();
    const phone = await signIn(user);
    const tablet = await signIn(user);
    const access = (data(await refresh(phone.refreshToken)) as { token: string; refreshToken: string });

    const res = await call(logoutAllRoute, post("/api/auth/logout-all", {}, access.token));
    expect(res.status).toBe(200);

    for (const id of [phone.familyId, tablet.familyId]) {
      expect((await family(id)).revokedReason).toBe("SIGN_OUT_EVERYWHERE");
    }
    expect((await refresh(access.refreshToken)).status).toBe(401);
    expect((await refresh(tablet.refreshToken)).status).toBe(401);
    expect((await call(listRides, getRides(access.token))).status).toBe(401);
  });

  it("refuses a family begun before the user's token version moved on (the portal's sign out everywhere)", async () => {
    const user = await createUser();
    const { refreshToken, familyId } = await signIn(user);
    await prisma.user.update({ where: { id: user.userId }, data: { tokenVersion: { increment: 1 } } });

    expect((await refresh(refreshToken)).status).toBe(401);
    expect((await family(familyId)).revokedReason).toBe("VERSION");
  });

  it("a suspended user cannot refresh, the family is revoked, and reinstating the account does not revive it", async () => {
    const user = await createUser("DRIVER");
    const { refreshToken, familyId } = await signIn(user);
    await prisma.user.update({ where: { id: user.userId }, data: { isActive: false } });

    const res = await refresh(refreshToken);
    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/suspended/);
    expect(res.body).not.toHaveProperty("data");
    expect((await family(familyId)).revokedReason).toBe("INACTIVE");

    await prisma.user.update({ where: { id: user.userId }, data: { isActive: true } });
    expect((await refresh(refreshToken)).status).toBe(401);
  });
});
