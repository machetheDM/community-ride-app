-- The API cannot make an admin, or take over one's account (threat model OC-6, ADR 0012).
--
-- ride_api could write every column of "User". No route sets a role, but someone who took over
-- the API could have made themselves an admin, created one, or put their own number on the
-- admin's account and signed in to the portal with it.
--
-- 1. ride_api may change only the columns its routes change: the push token, marketing consent
--    and the token version (sign out everywhere). Deleting an account goes through
--    ride.delete_account, which runs as the owner.
-- 2. Only the table's owner may create a user who is not a customer, or change a role. The
--    owner is who the migration job signs in as and who the SECURITY DEFINER functions run as
--    (register_member_user, register_store_owner), so members, store owners and the first admin
--    are made as before. A rule on the value and not a missing grant, because Prisma names
--    "role" in every insert: without the column's grant nobody could sign up. It names no role,
--    so it holds for one added later.
--
-- Safe for the code already running: it creates customers only and changes only those columns.

DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ride_api') THEN
    REVOKE UPDATE ON "ride"."User" FROM ride_api;
    GRANT UPDATE ("fcmToken", "pushProvider", "marketingConsentAt", "tokenVersion", "updatedAt") ON "ride"."User" TO ride_api;
  END IF;
END
$grants$;

-- Not SECURITY DEFINER: it must see who is asking.
CREATE FUNCTION "ride".only_owner_sets_role()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = "ride", pg_temp
AS $fn$
BEGIN
  IF NOT pg_has_role(current_user, (SELECT relowner FROM pg_class WHERE oid = TG_RELID), 'USAGE') THEN
    RAISE EXCEPTION 'permission denied: % may create customers only', current_user USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END
$fn$;

CREATE TRIGGER "User_only_owner_creates_staff" BEFORE INSERT ON "ride"."User"
  FOR EACH ROW WHEN (NEW."role" IS DISTINCT FROM 'CUSTOMER') EXECUTE FUNCTION "ride".only_owner_sets_role();
CREATE TRIGGER "User_only_owner_changes_role" BEFORE UPDATE ON "ride"."User"
  FOR EACH ROW WHEN (NEW."role" IS DISTINCT FROM OLD."role") EXECUTE FUNCTION "ride".only_owner_sets_role();
