-- Mobile sign-in sessions (threat model AU-4, ADR 0010).
-- A 15-minute access token plus an opaque refresh token, stored only as a keyed hash,
-- rotated on every use, grouped into a family per sign-in so a reused token revokes
-- every token descended from the same sign-in.

-- CreateEnum
CREATE TYPE "ride"."RefreshRevokeReason" AS ENUM ('SIGN_OUT', 'SIGN_OUT_EVERYWHERE', 'REUSE', 'INACTIVE', 'VERSION');

-- CreateTable
CREATE TABLE "ride"."RefreshTokenFamily" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenVersion" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "lastUsedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" TIMESTAMP(3),
    "revokedReason" "ride"."RefreshRevokeReason",

    CONSTRAINT "RefreshTokenFamily_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ride"."RefreshToken" (
    "id" TEXT NOT NULL,
    "familyId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),

    CONSTRAINT "RefreshToken_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RefreshTokenFamily_userId_revokedAt_idx" ON "ride"."RefreshTokenFamily"("userId", "revokedAt");

-- CreateIndex
CREATE UNIQUE INDEX "RefreshToken_tokenHash_key" ON "ride"."RefreshToken"("tokenHash");

-- CreateIndex
CREATE INDEX "RefreshToken_familyId_idx" ON "ride"."RefreshToken"("familyId");

-- AddForeignKey
ALTER TABLE "ride"."RefreshTokenFamily" ADD CONSTRAINT "RefreshTokenFamily_userId_fkey" FOREIGN KEY ("userId") REFERENCES "ride"."User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ride"."RefreshToken" ADD CONSTRAINT "RefreshToken_familyId_fkey" FOREIGN KEY ("familyId") REFERENCES "ride"."RefreshTokenFamily"("id") ON DELETE CASCADE ON UPDATE CASCADE;
