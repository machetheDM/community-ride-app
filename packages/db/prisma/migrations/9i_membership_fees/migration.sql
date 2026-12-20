-- The owner's console (backlog R6, ADR 0015): joining and administration fees,
-- the launch offer, and registering members from the portal.
--
-- 1. Four ledger kinds: JOINING_FEE_DUE and JOINING_FEE_PAID, ADMIN_FEE_DUE and
--    ADMIN_FEE_PAID, and "paymentMethod" (EFT or CASH) on a recorded payment.
-- 2. "FeeSchedule": the normal plan's fees as versions, never edited. The first
--    version is the owner's answer of 19 December 2026: R300 to join, R150 a month.
-- 3. "Promotion": an offer such as the launch offer. No row is written here: its
--    dates are the owner's to set in the portal.
-- 4. "Membership": each member's terms, written once at approval.
-- 5. Every operator already approved is grandfathered: a Membership with no
--    joining fee, owing the administration fee from next month (ADR 0015).
-- 6. Grants (ADR 0012). The portal may now add and approve drivers, riders and
--    their vehicles, which it could not before. It still may not insert a user
--    row: it adds a member's account through ride.register_member_user, which
--    refuses any role but DRIVER and RIDER, so the portal cannot create an admin.
--
-- Additive only: new enum values, a nullable column, new tables, a function and
-- grants. Safe for the code already running (AGENTS.md, Deploy).

-- AlterEnum
ALTER TYPE "ride"."LedgerKind" ADD VALUE 'JOINING_FEE_DUE';
ALTER TYPE "ride"."LedgerKind" ADD VALUE 'JOINING_FEE_PAID';
ALTER TYPE "ride"."LedgerKind" ADD VALUE 'ADMIN_FEE_DUE';
ALTER TYPE "ride"."LedgerKind" ADD VALUE 'ADMIN_FEE_PAID';

-- CreateEnum
CREATE TYPE "ride"."MemberKind" AS ENUM ('DRIVER', 'RIDER');

-- AlterTable
ALTER TABLE "ride"."LedgerEntry" ADD COLUMN "paymentMethod" TEXT;

-- CreateTable
CREATE TABLE "ride"."FeeSchedule" (
    "id" TEXT NOT NULL,
    "joiningFee" DECIMAL(10,2) NOT NULL,
    "adminFeeMonthly" DECIMAL(10,2) NOT NULL,
    "effectiveFrom" TIMESTAMP(3) NOT NULL,
    "note" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FeeSchedule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ride"."Promotion" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "joiningFee" DECIMAL(10,2) NOT NULL,
    "freeAdminMonths" INTEGER NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Promotion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ride"."Membership" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "ride"."MemberKind" NOT NULL,
    "joinedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "feeScheduleId" TEXT,
    "promotionId" TEXT,
    "grandfathered" BOOLEAN NOT NULL DEFAULT false,
    "normalJoiningFee" DECIMAL(10,2) NOT NULL,
    "joiningFee" DECIMAL(10,2) NOT NULL,
    "freeAdminMonths" INTEGER NOT NULL DEFAULT 0,
    "adminFeeFromMonth" TEXT NOT NULL,
    "approvedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Membership_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "FeeSchedule_effectiveFrom_idx" ON "ride"."FeeSchedule"("effectiveFrom");

-- CreateIndex
CREATE UNIQUE INDEX "Membership_userId_key" ON "ride"."Membership"("userId");

-- CreateIndex
CREATE INDEX "Membership_promotionId_idx" ON "ride"."Membership"("promotionId");

-- AddForeignKey
ALTER TABLE "ride"."Membership" ADD CONSTRAINT "Membership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "ride"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ride"."Membership" ADD CONSTRAINT "Membership_feeScheduleId_fkey" FOREIGN KEY ("feeScheduleId") REFERENCES "ride"."FeeSchedule"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ride"."Membership" ADD CONSTRAINT "Membership_promotionId_fkey" FOREIGN KEY ("promotionId") REFERENCES "ride"."Promotion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- The normal plan, as the owner set it on 19 December 2026 (backlog R6, Q9 and Q10).
-- In force from the first day of the month this runs in, South African time: a
-- month's administration fee is the plan in force on its first day, so a plan
-- starting mid-month would leave that month billed at nothing.
INSERT INTO "ride"."FeeSchedule" ("id", "joiningFee", "adminFeeMonthly", "effectiveFrom", "note")
VALUES (
  'fee-schedule-2026-12-19', 300.00, 150.00,
  (date_trunc('month', CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Johannesburg') AT TIME ZONE 'Africa/Johannesburg') AT TIME ZONE 'UTC',
  'The owner''s answer of 19 December 2026 (backlog R6, Q9 and Q10)'
);

-- Grandfathered: every operator approved before this migration. No joining fee;
-- the administration fee from the month after this one, in South African time.
INSERT INTO "ride"."Membership" ("id", "userId", "kind", "joinedAt", "grandfathered", "normalJoiningFee", "joiningFee", "adminFeeFromMonth")
SELECT 'grandfathered-' || d."userId", d."userId", 'DRIVER'::"ride"."MemberKind", d."createdAt", true, 0, 0,
       to_char(date_trunc('month', CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Johannesburg') + interval '1 month', 'YYYY-MM')
FROM "ride"."Driver" d WHERE d."isApproved" = true
UNION ALL
SELECT 'grandfathered-' || r."userId", r."userId", 'RIDER'::"ride"."MemberKind", r."createdAt", true, 0, 0,
       to_char(date_trunc('month', CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Johannesburg') + interval '1 month', 'YYYY-MM')
FROM "ride"."Rider" r WHERE r."isApproved" = true
ON CONFLICT ("userId") DO NOTHING;

-- Adds a member's account. The portal may call this and nothing else that
-- inserts a user, so the one role it can create is DRIVER or RIDER (ADR 0015).
CREATE FUNCTION "ride".register_member_user(p_id TEXT, p_phone TEXT, p_name TEXT, p_role TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = "ride", pg_temp
AS $fn$
BEGIN
  IF p_role IS NULL OR p_role NOT IN ('DRIVER', 'RIDER') THEN
    RAISE EXCEPTION 'register_member_user adds drivers and scooter riders only' USING ERRCODE = '42501';
  END IF;
  INSERT INTO "ride"."User" ("id", "phone", "name", "role", "isVerified", "updatedAt")
  VALUES (p_id, p_phone, p_name, p_role::"ride"."UserRole", false, CURRENT_TIMESTAMP);
END
$fn$;

REVOKE ALL ON FUNCTION "ride".register_member_user(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;

DO $grants$
DECLARE
  g record;
BEGIN
  FOR g IN
    SELECT * FROM (VALUES
      -- The normal plan: a change is a new version. No UPDATE: history is kept.
      ('ride_portal', 'SELECT, INSERT',                                 'FeeSchedule'),
      -- An offer's dates can be moved; every change writes an audit row, and a
      -- member keeps the terms copied to their Membership.
      ('ride_portal', 'SELECT, INSERT, UPDATE',                         'Promotion'),
      -- Written once at approval. No UPDATE: a member's terms never change.
      ('ride_portal', 'SELECT, INSERT',                                 'Membership'),
      -- Registering a member: their profile, vehicle and documents.
      ('ride_portal', 'INSERT',                                         'Driver'),
      ('ride_portal', 'INSERT',                                         'Rider'),
      ('ride_portal', 'INSERT',                                         'Vehicle'),
      ('ride_portal', 'INSERT',                                         'OperatorDocument'),
      -- Approving one: the approval flags, and the vehicle's seats.
      ('ride_portal', 'UPDATE ("isApproved", "updatedAt")',             'Driver'),
      ('ride_portal', 'UPDATE ("isApproved", "updatedAt")',             'Rider'),
      ('ride_portal', 'UPDATE ("isApproved", "seats", "updatedAt")',    'Vehicle')
    ) AS t(role, privileges, tbl)
  LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = g.role) THEN
      EXECUTE format('GRANT %s ON TABLE "ride".%I TO %I', g.privileges, g.tbl, g.role);
    END IF;
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ride_portal') THEN
    GRANT EXECUTE ON FUNCTION "ride".register_member_user(TEXT, TEXT, TEXT, TEXT) TO ride_portal;
  END IF;
END
$grants$;
