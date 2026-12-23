-- Account deletion (ADR 0019; Google Play's account deletion rule; POPIA s14 and s24).
--
-- 1. "User"."deletedAt": when the person deleted the account. The row stays, emptied, because
--    fees, orders and audit rows point at it.
-- 2. ride.account_deletion_blocks: what must be finished first, as codes. The apps read it before
--    they offer the button and delete_account reads it again under a lock, so there is one rule.
-- 3. ride.delete_account: erases the person in one transaction, or does nothing.
--
-- 4. A trigger that refuses a new ride, order, errand or trip request for a deleted account. A
--    request already past its sign-in check when the account went would otherwise still be written.
--
-- No app role may DELETE (ADR 0012), so the erasing is a SECURITY DEFINER function that does this
-- one thing. It takes a user id and trusts its caller to have proved the phone: the API calls it
-- only after a fresh code sent to that number. It refuses merchants, admins and suspended accounts
-- itself, whoever calls it.
--
-- The words a person reads for each code are in packages/db/src/account-deletion.ts, and the
-- privacy page (/privacy) lists what is deleted and kept. Change them together.

ALTER TABLE "ride"."User" ADD COLUMN "deletedAt" TIMESTAMP(3);

CREATE FUNCTION "ride".account_deletion_blocks(p_user TEXT)
RETURNS TEXT[]
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = "ride", pg_temp
AS $fn$
DECLARE
  v_role TEXT;
  v_active BOOLEAN;
  v_blocks TEXT[] := '{}';
  v_owed NUMERIC;
BEGIN
  SELECT "role"::text, "isActive" INTO v_role, v_active FROM "ride"."User" WHERE "id" = p_user;
  IF NOT FOUND THEN
    RETURN ARRAY['NOT_FOUND'];
  END IF;

  IF EXISTS (
    SELECT 1 FROM "ride"."Ride" r LEFT JOIN "ride"."Driver" d ON d."id" = r."driverId"
     WHERE (r."customerId" = p_user OR d."userId" = p_user) AND r."status" NOT IN ('COMPLETED', 'CANCELLED')
  ) THEN
    v_blocks := v_blocks || 'RIDE_OPEN'::text;
  END IF;

  -- An errand's own order is covered by ERRAND_OPEN.
  IF EXISTS (
    SELECT 1 FROM "ride"."Order"
     WHERE "customerId" = p_user AND "errandId" IS NULL AND "status" NOT IN ('DELIVERED', 'CANCELLED')
  ) THEN
    v_blocks := v_blocks || 'ORDER_OPEN'::text;
  END IF;

  IF EXISTS (
    SELECT 1 FROM "ride"."Delivery" d JOIN "ride"."Rider" r ON r."id" = d."riderId"
     WHERE r."userId" = p_user AND d."status" NOT IN ('DELIVERED', 'FAILED')
  ) THEN
    v_blocks := v_blocks || 'DELIVERY_OPEN'::text;
  END IF;

  -- A seat or a trip still to come. One whose event is more than a day past no longer holds
  -- anybody: nothing closes a request that nobody took.
  IF EXISTS (
    SELECT 1 FROM "ride"."TripRequest" t JOIN "ride"."Event" e ON e."id" = t."eventId"
     WHERE t."customerId" = p_user AND t."status" IN ('WAITING', 'CONFIRMING', 'BOOKED', 'BOARDED')
       AND COALESCE(e."endsAt", e."startsAt") > CURRENT_TIMESTAMP - INTERVAL '1 day'
  ) OR EXISTS (
    SELECT 1 FROM "ride"."GroupTrip" g JOIN "ride"."Driver" d ON d."id" IN (g."driverId", g."counterDriverId")
     WHERE d."userId" = p_user AND g."status" IN ('COUNTERED', 'BOOKED')
       AND g."departAt" > CURRENT_TIMESTAMP - INTERVAL '1 day'
  ) THEN
    v_blocks := v_blocks || 'TRIP_OPEN'::text;
  END IF;

  -- Open until the rest of the money is recorded as paid: before that the payee and the customer
  -- still need each other.
  IF EXISTS (
    SELECT 1 FROM "ride"."Errand"
     WHERE (("customerId" = p_user) OR ("payeeUserId" = p_user))
       AND ("status" NOT IN ('DELIVERED', 'CANCELLED', 'DECLINED') OR ("status" = 'DELIVERED' AND "balanceConfirmedAt" IS NULL))
  ) THEN
    v_blocks := v_blocks || 'ERRAND_OPEN'::text;
  END IF;

  -- The same signs as OWED_SIGN (packages/db/src/trips.ts); account-deletion.int.test.ts compares
  -- them. The joining fee counts nothing in either.
  SELECT COALESCE(SUM(CASE
           WHEN "kind" IN ('FEE_DUE', 'ADJUSTMENT', 'ADMIN_FEE_DUE') THEN "amount"
           WHEN "kind" IN ('FEE_PAID', 'ADMIN_FEE_PAID') THEN -"amount"
           ELSE 0 END), 0)
    INTO v_owed FROM "ride"."LedgerEntry" WHERE "operatorUserId" = p_user;
  IF v_owed > 0 THEN
    v_blocks := v_blocks || 'FEES_OWED'::text;
  END IF;

  -- One code for all of these, so nobody learns from it that someone reported them (PL-4).
  IF v_role NOT IN ('CUSTOMER', 'DRIVER', 'RIDER', 'ERRAND_AGENT') OR NOT v_active OR EXISTS (
    SELECT 1 FROM "ride"."TripReport" WHERE "reportedUserId" = p_user AND ("status" = 'OPEN' OR "holdsOperator")
  ) THEN
    v_blocks := v_blocks || 'TEAM_REVIEW'::text;
  END IF;

  RETURN v_blocks;
END
$fn$;

CREATE FUNCTION "ride".delete_account(p_user TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = "ride", pg_temp
AS $fn$
DECLARE
  v_blocks TEXT[];
  v_photos TEXT[];
  v_driver TEXT;
  v_rider TEXT;
BEGIN
  -- refuse_deleted_customer takes a key-share lock on this row, so a new ride waits for us or we for it.
  PERFORM 1 FROM "ride"."User" WHERE "id" = p_user FOR UPDATE;
  v_blocks := "ride".account_deletion_blocks(p_user);
  IF cardinality(v_blocks) > 0 THEN
    RETURN jsonb_build_object('deleted', false, 'blocks', to_jsonb(v_blocks), 'photoKeys', '[]'::jsonb);
  END IF;

  SELECT "id" INTO v_driver FROM "ride"."Driver" WHERE "userId" = p_user;
  SELECT "id" INTO v_rider FROM "ride"."Rider" WHERE "userId" = p_user;

  -- Photos live outside the database: the caller removes the files these keys name.
  SELECT COALESCE(array_agg(k), '{}') INTO v_photos FROM (
    SELECT "scriptKey" AS k FROM "ride"."Errand" WHERE "customerId" = p_user AND "scriptKey" IS NOT NULL
    UNION ALL
    SELECT s."photoKey" FROM "ride"."ErrandSlip" s JOIN "ride"."Errand" e ON e."id" = s."errandId" WHERE e."customerId" = p_user
  ) keys;

  -- Rides: the route points go, and the places become an area of about a kilometre. A ride that was
  -- reported keeps both: it is the record of what happened to somebody (ADR 0011).
  DELETE FROM "ride"."RideLocation" l USING "ride"."Ride" r
   WHERE l."rideId" = r."id" AND (r."customerId" = p_user OR r."driverId" = v_driver)
     AND NOT EXISTS (SELECT 1 FROM "ride"."TripReport" t WHERE t."rideId" = r."id");
  UPDATE "ride"."Ride" r
     SET "pickupAddress" = 'Removed', "dropoffAddress" = 'Removed', "pickupNote" = NULL,
         "pickupLat" = round(r."pickupLat"::numeric, 2), "pickupLng" = round(r."pickupLng"::numeric, 2),
         "dropoffLat" = round(r."dropoffLat"::numeric, 2), "dropoffLng" = round(r."dropoffLng"::numeric, 2),
         "cancelReason" = CASE WHEN r."cancelledBy" = 'CUSTOMER' THEN NULL ELSE r."cancelReason" END,
         "updatedAt" = CURRENT_TIMESTAMP
   WHERE r."customerId" = p_user
     AND NOT EXISTS (SELECT 1 FROM "ride"."TripReport" t WHERE t."rideId" = r."id");

  -- Store orders, and the orders that carried an errand.
  DELETE FROM "ride"."DeliveryLocation" l USING "ride"."Delivery" d, "ride"."Order" o
   WHERE l."deliveryId" = d."id" AND d."orderId" = o."id" AND (o."customerId" = p_user OR d."riderId" = v_rider);
  UPDATE "ride"."OrderItem" i SET "notes" = NULL FROM "ride"."Order" o WHERE i."orderId" = o."id" AND o."customerId" = p_user;
  UPDATE "ride"."Delivery" d SET "handoverCodeEnc" = NULL, "updatedAt" = CURRENT_TIMESTAMP
    FROM "ride"."Order" o WHERE d."orderId" = o."id" AND o."customerId" = p_user;
  UPDATE "ride"."Order" o
     SET "deliveryAddress" = 'Removed', "notes" = NULL,
         "deliveryLat" = round(o."deliveryLat"::numeric, 2), "deliveryLng" = round(o."deliveryLng"::numeric, 2),
         "cancelReason" = CASE WHEN o."cancelledBy" = 'CUSTOMER' THEN NULL ELSE o."cancelReason" END,
         "updatedAt" = CURRENT_TIMESTAMP
   WHERE o."customerId" = p_user;

  -- Errands: what they asked for, the messages and the photos. A pharmacy order is health
  -- information (POPIA s26), so nothing of its content stays.
  DELETE FROM "ride"."ErrandMessage" m USING "ride"."Errand" e WHERE m."errandId" = e."id" AND e."customerId" = p_user;
  DELETE FROM "ride"."ErrandSlip" s USING "ride"."Errand" e WHERE s."errandId" = e."id" AND e."customerId" = p_user;
  UPDATE "ride"."ErrandItem" i SET "name" = 'Removed', "question" = NULL, "answer" = NULL, "updatedAt" = CURRENT_TIMESTAMP
    FROM "ride"."Errand" e WHERE i."errandId" = e."id" AND e."customerId" = p_user;
  UPDATE "ride"."Errand" e
     SET "deliveryAddress" = 'Removed', "addressNote" = NULL, "requestEnc" = NULL, "scriptKey" = NULL,
         "declineReason" = NULL, "closeReason" = NULL,
         "deliveryLat" = round(e."deliveryLat"::numeric, 2), "deliveryLng" = round(e."deliveryLng"::numeric, 2),
         "updatedAt" = CURRENT_TIMESTAMP
   WHERE e."customerId" = p_user;

  UPDATE "ride"."TripRequest" SET "checkInCodeEnc" = NULL, "updatedAt" = CURRENT_TIMESTAMP WHERE "customerId" = p_user;
  -- A request for an event long past must not sit in a pool.
  UPDATE "ride"."TripRequest" SET "status" = 'CANCELLED', "updatedAt" = CURRENT_TIMESTAMP
   WHERE "customerId" = p_user AND "status" IN ('WAITING', 'CONFIRMING');

  UPDATE "ride"."Rating" SET "comment" = NULL WHERE "raterId" = p_user;
  DELETE FROM "ride"."SupportMessage" m USING "ride"."SupportTicket" t WHERE m."ticketId" = t."id" AND t."userId" = p_user;
  DELETE FROM "ride"."SupportTicket" WHERE "userId" = p_user;
  DELETE FROM "ride"."Notification" WHERE "userId" = p_user;
  DELETE FROM "ride"."OrderReminder" WHERE "userId" = p_user;

  -- Operators: ID number, licence, papers, plate, bank account and position.
  DELETE FROM "ride"."OperatorDocument" WHERE "userId" = p_user;
  DELETE FROM "ride"."PayeeAccount" WHERE "userId" = p_user;
  UPDATE "ride"."ShopperProfile" SET "isApproved" = false, "updatedAt" = CURRENT_TIMESTAMP WHERE "userId" = p_user;
  UPDATE "ride"."Vehicle" SET "licensePlate" = 'DELETED-' || "id", "isApproved" = false, "updatedAt" = CURRENT_TIMESTAMP
   WHERE "driverId" = v_driver OR "riderId" = v_rider;
  UPDATE "ride"."Driver"
     SET "licenseNumber" = 'DELETED-' || "id", "idNumberEnc" = NULL, "idNumberHash" = NULL, "idNumberLast4" = NULL,
         "isOnline" = false, "isApproved" = false, "currentLat" = NULL, "currentLng" = NULL, "heading" = NULL, "updatedAt" = CURRENT_TIMESTAMP
   WHERE "id" = v_driver;
  UPDATE "ride"."Rider"
     SET "idNumberEnc" = NULL, "idNumberHash" = NULL, "idNumberLast4" = NULL,
         "isOnline" = false, "isApproved" = false, "currentLat" = NULL, "currentLng" = NULL, "updatedAt" = CURRENT_TIMESTAMP
   WHERE "id" = v_rider;

  -- Every sign-in ends with the account. Its tokens go with their families. The sign-in codes stay
  -- for the nightly prune (48 hours): they hold the number's daily SMS limit (otp.ts).
  DELETE FROM "ride"."RefreshTokenFamily" WHERE "userId" = p_user;
  UPDATE "ride"."User"
     SET "phone" = 'deleted-' || "id", "email" = NULL, "name" = 'Deleted account', "avatar" = NULL,
         "fcmToken" = NULL, "marketingConsentAt" = NULL, "isVerified" = false, "isActive" = false,
         "tokenVersion" = "tokenVersion" + 1, "deletedAt" = CURRENT_TIMESTAMP, "updatedAt" = CURRENT_TIMESTAMP
   WHERE "id" = p_user;

  RETURN jsonb_build_object('deleted', true, 'blocks', '[]'::jsonb, 'photoKeys', to_jsonb(v_photos));
END
$fn$;

-- SECURITY DEFINER, so the check works whichever role inserts.
CREATE FUNCTION "ride".refuse_deleted_customer()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = "ride", pg_temp
AS $fn$
BEGIN
  PERFORM 1 FROM "ride"."User" WHERE "id" = NEW."customerId" AND "deletedAt" IS NULL FOR KEY SHARE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'This account was deleted' USING ERRCODE = '23503';
  END IF;
  RETURN NEW;
END
$fn$;
REVOKE ALL ON FUNCTION "ride".refuse_deleted_customer() FROM PUBLIC;

CREATE TRIGGER "Ride_refuse_deleted_customer" BEFORE INSERT ON "ride"."Ride" FOR EACH ROW EXECUTE FUNCTION "ride".refuse_deleted_customer();
CREATE TRIGGER "Order_refuse_deleted_customer" BEFORE INSERT ON "ride"."Order" FOR EACH ROW EXECUTE FUNCTION "ride".refuse_deleted_customer();
CREATE TRIGGER "Errand_refuse_deleted_customer" BEFORE INSERT ON "ride"."Errand" FOR EACH ROW EXECUTE FUNCTION "ride".refuse_deleted_customer();
CREATE TRIGGER "TripRequest_refuse_deleted_customer" BEFORE INSERT ON "ride"."TripRequest" FOR EACH ROW EXECUTE FUNCTION "ride".refuse_deleted_customer();

REVOKE ALL ON FUNCTION "ride".account_deletion_blocks(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION "ride".delete_account(TEXT) FROM PUBLIC;

DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ride_api') THEN
    GRANT EXECUTE ON FUNCTION "ride".account_deletion_blocks(TEXT) TO "ride_api";
    GRANT EXECUTE ON FUNCTION "ride".delete_account(TEXT) TO "ride_api";
  END IF;
END
$grants$;
