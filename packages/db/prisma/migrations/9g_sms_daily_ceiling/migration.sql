-- The platform's daily ceiling on sign-in codes (threat model AU-9, ADR 0016, gaps item 23).
--
-- The per-number send cap (three in fifteen minutes, ten a day) does not bound what an
-- attacker spends across many numbers. "SmsDailyCount" holds one row per South African
-- calendar day; `issueOtp` (packages/db/src/otp.ts) reserves a send with one conditional
-- UPDATE ... WHERE "sent" < ceiling, so the count holds across every API instance.
--
-- Additive only: a new table and grants. Safe for the code already running.

-- CreateTable
CREATE TABLE "ride"."SmsDailyCount" (
    "day" TEXT NOT NULL,
    "sent" INTEGER NOT NULL DEFAULT 0,
    "ceilingReachedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SmsDailyCount_pkey" PRIMARY KEY ("day"),
    -- Hand-written: a calendar day, and a count that never goes below zero.
    CONSTRAINT "SmsDailyCount_day_check" CHECK ("day" ~ '^\d{4}-\d{2}-\d{2}$'),
    CONSTRAINT "SmsDailyCount_sent_check" CHECK ("sent" >= 0)
);

-- Grants (ADR 0012): the same pattern as 8_db_roles, each grant only if its role exists.
-- Both the API and the portal issue codes through `@ride/db/otp`. No role may delete a
-- day's count, and none needs to: it holds no personal data.
DO $grants$
DECLARE
  g record;
BEGIN
  FOR g IN
    SELECT * FROM (VALUES
      ('ride_api',    'SELECT, INSERT, UPDATE', 'SmsDailyCount'),
      ('ride_portal', 'SELECT, INSERT, UPDATE', 'SmsDailyCount')
    ) AS t(role, privileges, tbl)
  LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = g.role) THEN
      EXECUTE format('GRANT %s ON TABLE "ride".%I TO %I', g.privileges, g.tbl, g.role);
    END IF;
  END LOOP;
END
$grants$;
