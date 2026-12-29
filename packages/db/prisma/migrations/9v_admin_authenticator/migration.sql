-- An admin's second step at the portal: an authenticator app (ADR 0023, threat model OC-9).
--
-- One row per admin who has set one up; no row means the next sign-in sets one up. The secret is
-- encrypted, the recovery codes are hashes, and ride_api holds nothing here: a hijacked API must
-- not be able to read, add or remove an admin's second step.
--
-- Safe for the code already running: a new table only, which the version before this ignores.

CREATE TABLE "ride"."AdminAuthenticator" (
    "userId" TEXT NOT NULL,
    "secretEnc" TEXT NOT NULL,
    "lastUsedStep" INTEGER NOT NULL,
    "recoveryHashes" TEXT[] NOT NULL,
    "failures" INTEGER NOT NULL DEFAULT 0,
    "windowStartedAt" TIMESTAMP(3) NOT NULL,
    "setUpAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdminAuthenticator_pkey" PRIMARY KEY ("userId"),
    CONSTRAINT "AdminAuthenticator_userId_fkey" FOREIGN KEY ("userId")
      REFERENCES "ride"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- The portal alone, and no DELETE: only the schema's owner removes a second step
-- (packages/db/scripts/reset-admin-authenticator.ts).
DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ride_portal') THEN
    GRANT SELECT, INSERT, UPDATE ON TABLE "ride"."AdminAuthenticator" TO ride_portal;
  END IF;
END
$grants$;
