-- Indexes for the nightly prune (packages/db/src/prune.ts, infra/gcp/prune.tf).
-- Additive only: safe for the code already running (AGENTS.md, Deploy).

-- CreateIndex
CREATE INDEX "OtpCode_createdAt_idx" ON "ride"."OtpCode"("createdAt");

-- CreateIndex
CREATE INDEX "RefreshToken_expiresAt_idx" ON "ride"."RefreshToken"("expiresAt");
