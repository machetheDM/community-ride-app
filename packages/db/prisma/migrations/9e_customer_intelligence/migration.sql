-- Customer intelligence, rules first (backlog R5, docs/ai/customer-intelligence-plan.md).
--
-- 1. "User"."marketingConsentAt": consent to marketing under POPIA s69. Null, the
--    default, is no consent. The API already holds SELECT and UPDATE on "User".
-- 2. "OrderReminder": one row per "did you forget to order?" reminder. The unique
--    key (user, South African day) makes "at most one a day" a fact of the database.
-- 3. A fourth workload role, ride_remind, for the reminder job
--    (packages/db/scripts/remind.ts). It reads only the columns the rule needs, never a
--    name, phone number or address, and may append reminders and audit rows. It may
--    not delete anything.
--
-- Additive only: a nullable column, a new table and grants. Safe for the code
-- already running (AGENTS.md, Deploy).

-- AlterTable
ALTER TABLE "ride"."User" ADD COLUMN "marketingConsentAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "ride"."OrderReminder" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "localDate" DATE NOT NULL,
    "habitMinute" INTEGER NOT NULL,
    "matchedDays" INTEGER NOT NULL,
    "rule" TEXT NOT NULL,
    "pushed" BOOLEAN NOT NULL DEFAULT false,
    "sentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderReminder_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OrderReminder_sentAt_idx" ON "ride"."OrderReminder"("sentAt");

-- CreateIndex
CREATE UNIQUE INDEX "OrderReminder_userId_localDate_key" ON "ride"."OrderReminder"("userId", "localDate");

-- AddForeignKey
ALTER TABLE "ride"."OrderReminder" ADD CONSTRAINT "OrderReminder_userId_fkey" FOREIGN KEY ("userId") REFERENCES "ride"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- The reminder job's role (ADR 0012): created only if missing and only if the
-- migrating user may create roles, exactly as 8_db_roles does.
DO $roles$
DECLARE
  may_create boolean;
BEGIN
  SELECT rolsuper OR rolcreaterole INTO may_create FROM pg_roles WHERE rolname = current_user;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ride_remind') THEN
    IF may_create THEN
      CREATE ROLE ride_remind NOLOGIN;
    ELSE
      RAISE NOTICE 'Role ride_remind does not exist and % may not create roles; its grants are skipped.', current_user;
    END IF;
  END IF;
END
$roles$;

DO $grants$
DECLARE
  g record;
BEGIN
  FOR g IN
    SELECT * FROM (VALUES
      -- Who may be reminded: consent, an active customer, and where to send it.
      -- "fcmToken" is the push token's column (`pushToken` in the schema).
      ('ride_remind', 'SELECT ("id", "role", "isActive", "marketingConsentAt", "fcmToken")', 'User'),
      -- The habit: when each customer ordered. Never what, where or for how much.
      ('ride_remind', 'SELECT ("id", "customerId", "status", "createdAt")',                  'Order'),
      -- Claim the day first, then mark it pushed. No DELETE: a reminder is a record.
      ('ride_remind', 'SELECT, INSERT, UPDATE ("pushed")',                                    'OrderReminder'),
      ('ride_remind', 'INSERT',                                                               'AuditLog')
    ) AS t(role, privileges, tbl)
  LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = g.role) THEN
      EXECUTE format('GRANT %s ON TABLE "ride".%I TO %I', g.privileges, g.tbl, g.role);
    END IF;
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ride_remind') THEN
    GRANT USAGE ON SCHEMA "ride" TO ride_remind;
  END IF;
END
$grants$;
