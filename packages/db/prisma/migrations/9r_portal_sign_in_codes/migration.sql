-- The portal's own sign-in codes (threat model OC-8, ADR 0012 addendum).
--
-- The apps and the portal shared "OtpCode", which ride_api may read and write. So whoever took
-- over the API could have written a code for an admin's number and signed in to the portal with it.
-- The portal's codes move to a table the API's role holds nothing on, hashed under a key the API
-- does not have (packages/db/src/otp.ts, `portalOtpStore`).
--
-- Safe for the code already running: the portal before this version keeps its rights on "OtpCode",
-- which it needs until its traffic has moved, and again after a roll-back. A later migration takes
-- them away. A person half-way through signing in to the portal at that moment asks for a new code.

CREATE TABLE "ride"."PortalOtpCode" (
    "id" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "used" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PortalOtpCode_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "PortalOtpCode_phone_createdAt_idx" ON "ride"."PortalOtpCode"("phone", "createdAt");
CREATE INDEX "PortalOtpCode_createdAt_idx" ON "ride"."PortalOtpCode"("createdAt");

-- Nothing for ride_api, on purpose: that is the point of the table.
DO $grants$
DECLARE
  g record;
BEGIN
  FOR g IN
    SELECT * FROM (VALUES
      ('ride_portal', 'SELECT, INSERT, UPDATE',                         'PortalOtpCode'),
      ('ride_prune',  'SELECT ("id", "createdAt", "expiresAt"), DELETE', 'PortalOtpCode')
    ) AS t(role, privileges, tbl)
  LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = g.role) THEN
      EXECUTE format('GRANT %s ON TABLE "ride".%I TO %I', g.privileges, g.tbl, g.role);
    END IF;
  END LOOP;
END
$grants$;
