-- Rate counters shared by every API instance (docs/architecture/gaps.md items 6 and 7,
-- threat model RD-13): the Maps daily cap per account and the sign-in limit per address.
-- Additive only, so it is safe for the code already running.

-- CreateTable
CREATE TABLE "ride"."RateCounter" (
    "scope" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "resetAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "RateCounter_pkey" PRIMARY KEY ("scope","key")
);

-- CreateIndex
CREATE INDEX "RateCounter_resetAt_idx" ON "ride"."RateCounter"("resetAt");

-- Grants (ADR 0012): the same pattern as 8_db_roles, each grant only if its role exists.
-- The API counts: one INSERT ... ON CONFLICT DO UPDATE ... RETURNING, which needs all
-- three. The prune deletes rows whose window has ended and reads only "resetAt" to find
-- them, never "key", which can be a client address. No role else touches the table.
DO $grants$
DECLARE
  g record;
BEGIN
  FOR g IN
    SELECT * FROM (VALUES
      ('ride_api',   'SELECT, INSERT, UPDATE',      'RateCounter'),
      ('ride_prune', 'SELECT ("resetAt"), DELETE', 'RateCounter')
    ) AS t(role, privileges, tbl)
  LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = g.role) THEN
      EXECUTE format('GRANT %s ON TABLE "ride".%I TO %I', g.privileges, g.tbl, g.role);
    END IF;
  END LOOP;
END
$grants$;
