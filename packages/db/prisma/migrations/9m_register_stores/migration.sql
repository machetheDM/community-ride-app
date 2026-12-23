-- Adding a store and its owner from the portal (threat model OC-7).
--
-- 1. The owner's account comes only from ride.register_store_owner. The role is
--    written here, never passed in, so it cannot make an admin (as OC-1 for
--    members). ride_portal still has no INSERT on "User" or "Merchant".
-- 2. ride_portal may insert a store. It could already update every column of one.
-- 3. ride_portal may add a store's shelf (StoreCategory) and rename one, which is
--    how a store's kind is set and corrected: customers find a store by it.
--
-- Safe for the code already running: nothing existing changes.

CREATE FUNCTION "ride".register_store_owner(p_user TEXT, p_merchant TEXT, p_phone TEXT, p_name TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = "ride", pg_temp
AS $fn$
BEGIN
  IF p_phone IS NULL OR p_phone !~ '^\+27[0-9]{9}$' THEN
    RAISE EXCEPTION 'register_store_owner needs a South African number' USING ERRCODE = '22023';
  END IF;
  INSERT INTO "ride"."User" ("id", "phone", "name", "role", "isVerified", "updatedAt")
  VALUES (p_user, p_phone, p_name, 'MERCHANT', false, CURRENT_TIMESTAMP);
  -- An admin registered them in person; what customers see is the store's own approval.
  INSERT INTO "ride"."Merchant" ("id", "userId", "isApproved", "updatedAt")
  VALUES (p_merchant, p_user, true, CURRENT_TIMESTAMP);
END
$fn$;

REVOKE ALL ON FUNCTION "ride".register_store_owner(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;

DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ride_portal') THEN
    GRANT EXECUTE ON FUNCTION "ride".register_store_owner(TEXT, TEXT, TEXT, TEXT) TO ride_portal;
    GRANT INSERT ON "ride"."Store" TO ride_portal;
    GRANT INSERT, UPDATE ("name") ON "ride"."StoreCategory" TO ride_portal;
  END IF;
END
$grants$;
