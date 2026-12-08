-- One database role per workload (threat model IN-4, ADR 0012).
--
-- The schema stays owned by the user that runs migrations. The API and the portal
-- each get a group role holding exactly the privileges their code uses, read
-- from the code on 6 December 2026. The nightly prune (packages/db/src/prune.ts)
-- gets a third, ride_prune, with DELETE on the three sign-in tables and nothing
-- more. Their sign-in users (Cloud SQL IAM users,
-- one per service account) are made members by the migration job
-- (packages/db/scripts/migrate-job.ts), never here: user names differ per project.
--
-- Safe everywhere:
-- - The group roles are NOLOGIN and have no password. Nobody signs in as them.
-- - Created only if missing, and only if the migrating user may create roles
--   (a superuser locally and in CI; a member of cloudsqlsuperuser on Cloud SQL).
--   Otherwise a NOTICE is raised and the grants are skipped: the apps then fail
--   closed with "permission denied", they never get more.
-- - Every grant checks that its role exists first.
--
-- What neither app may do, enforced below by leaving it out:
-- - DELETE from any table. No app code path deletes a row; only ride_prune
--   deletes, and only expired sign-in codes and refresh tokens.
-- - UPDATE "LedgerEntry" or "AuditLog". Money and the audit trail are events
--   (ADR 0003): written once, never changed.
-- - Touch "_prisma_migrations".
-- The portal additionally has no access to refresh tokens, location traces,
-- earnings or notifications, and may change only "tokenVersion" (sign out
-- everywhere) on a user.
--
-- Prisma's create and update return the row (INSERT/UPDATE ... RETURNING), which
-- needs SELECT, so a table an app writes is also one it reads. The exception is
-- "AuditLog": recordAudit writes with createMany, which returns nothing, so the
-- portal and the prune may append to it without being able to read it.
--
-- A later migration that adds a table grants it in the same file, or says why
-- not; the integration test db-roles.int.test.ts fails on a table nobody decided.

DO $roles$
DECLARE
  may_create boolean;
  r text;
BEGIN
  SELECT rolsuper OR rolcreaterole INTO may_create FROM pg_roles WHERE rolname = current_user;
  FOREACH r IN ARRAY ARRAY['ride_api', 'ride_portal', 'ride_prune'] LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      IF may_create THEN
        EXECUTE format('CREATE ROLE %I NOLOGIN', r);
      ELSE
        RAISE NOTICE 'Role % does not exist and % may not create roles; its grants are skipped.', r, current_user;
      END IF;
    END IF;
  END LOOP;
END
$roles$;

DO $grants$
DECLARE
  g record;
BEGIN
  FOR g IN
    SELECT * FROM (VALUES
      -- ── API: the mobile apps' backend and the public event pages ──
      ('ride_api', 'SELECT, INSERT, UPDATE', 'User'),
      ('ride_api', 'SELECT, UPDATE',         'Driver'),
      ('ride_api', 'SELECT, UPDATE',         'Rider'),
      ('ride_api', 'SELECT',                 'Vehicle'),
      ('ride_api', 'SELECT, INSERT, UPDATE', 'Ride'),
      ('ride_api', 'SELECT',                 'Merchant'),
      ('ride_api', 'SELECT',                 'Complex'),
      ('ride_api', 'SELECT',                 'Store'),
      ('ride_api', 'SELECT',                 'StoreCategory'),
      ('ride_api', 'SELECT, UPDATE',         'Product'),
      ('ride_api', 'SELECT, INSERT, UPDATE', 'Order'),
      ('ride_api', 'SELECT, INSERT',         'OrderItem'),
      ('ride_api', 'SELECT, INSERT, UPDATE', 'Delivery'),
      ('ride_api', 'SELECT',                 'Payment'),
      ('ride_api', 'SELECT',                 'Rating'),
      ('ride_api', 'SELECT',                 'PricingConfig'),
      ('ride_api', 'SELECT, INSERT, UPDATE', 'OtpCode'),
      ('ride_api', 'SELECT, INSERT, UPDATE', 'RefreshTokenFamily'),
      ('ride_api', 'SELECT, INSERT, UPDATE', 'RefreshToken'),
      ('ride_api', 'SELECT, INSERT',         'AuditLog'),
      ('ride_api', 'SELECT',                 'Venue'),
      ('ride_api', 'SELECT',                 'Event'),
      ('ride_api', 'SELECT, INSERT',         'EventVisit'),
      ('ride_api', 'SELECT',                 'PickupPoint'),
      ('ride_api', 'SELECT, INSERT, UPDATE', 'TripRequest'),
      ('ride_api', 'SELECT, INSERT, UPDATE', 'GroupTrip'),
      ('ride_api', 'SELECT, INSERT, UPDATE', 'OperatorDocument'),
      ('ride_api', 'SELECT, INSERT',         'LedgerEntry'),
      ('ride_api', 'SELECT, INSERT',         'TripReport'),

      -- ── Portal: merchants and admins ──
      ('ride_portal', 'SELECT',                        'User'),
      ('ride_portal', 'UPDATE ("tokenVersion", "updatedAt")', 'User'),
      ('ride_portal', 'SELECT',                        'Driver'),
      ('ride_portal', 'SELECT',                        'Rider'),
      ('ride_portal', 'SELECT',                        'Vehicle'),
      ('ride_portal', 'SELECT',                        'Ride'),
      ('ride_portal', 'SELECT',                        'Merchant'),
      ('ride_portal', 'SELECT, INSERT',                'Complex'),
      ('ride_portal', 'SELECT, UPDATE',                'Store'),
      ('ride_portal', 'SELECT',                        'StoreCategory'),
      ('ride_portal', 'SELECT',                        'Product'),
      ('ride_portal', 'SELECT, UPDATE',                'Order'),
      ('ride_portal', 'SELECT',                        'OrderItem'),
      ('ride_portal', 'SELECT',                        'Delivery'),
      ('ride_portal', 'SELECT',                        'Payment'),
      ('ride_portal', 'SELECT',                        'PricingConfig'),
      ('ride_portal', 'SELECT',                        'DeliveryZone'),
      ('ride_portal', 'SELECT, INSERT, UPDATE',        'OtpCode'),
      ('ride_portal', 'SELECT, UPDATE',                'RefreshTokenFamily'),
      ('ride_portal', 'INSERT',                        'AuditLog'),
      ('ride_portal', 'SELECT, INSERT, UPDATE',        'Venue'),
      ('ride_portal', 'SELECT, INSERT, UPDATE',        'Event'),
      ('ride_portal', 'SELECT, INSERT',                'EventSpend'),
      ('ride_portal', 'SELECT',                        'EventVisit'),
      ('ride_portal', 'SELECT, INSERT',                'PickupPoint'),
      ('ride_portal', 'SELECT, UPDATE',                'TripRequest'),
      ('ride_portal', 'SELECT, UPDATE',                'GroupTrip'),
      ('ride_portal', 'SELECT, UPDATE',                'OperatorDocument'),
      ('ride_portal', 'SELECT, INSERT',                'LedgerEntry'),
      ('ride_portal', 'SELECT, INSERT, UPDATE',        'ModelCall'),
      ('ride_portal', 'SELECT, UPDATE',                'TripReport'),
      ('ride_portal', 'SELECT, INSERT',                'EventPost'),

      -- ── Prune: the nightly delete of expired sign-in rows (ADR 0010) ──
      -- SELECT only on the columns its WHERE clauses read: never a code hash,
      -- a token hash or a phone number.
      ('ride_prune', 'SELECT ("id", "createdAt", "expiresAt"), DELETE',                'OtpCode'),
      ('ride_prune', 'SELECT ("id", "expiresAt"), DELETE',                             'RefreshToken'),
      ('ride_prune', 'SELECT ("id", "revokedAt", "expiresAt", "lastUsedAt"), DELETE', 'RefreshTokenFamily'),
      ('ride_prune', 'INSERT',                                                         'AuditLog')
    ) AS t(role, privileges, tbl)
  LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = g.role) THEN
      EXECUTE format('GRANT %s ON TABLE "ride".%I TO %I', g.privileges, g.tbl, g.role);
    END IF;
  END LOOP;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ride_api') THEN
    GRANT USAGE ON SCHEMA "ride" TO ride_api;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ride_portal') THEN
    GRANT USAGE ON SCHEMA "ride" TO ride_portal;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ride_prune') THEN
    GRANT USAGE ON SCHEMA "ride" TO ride_prune;
  END IF;
END
$grants$;
