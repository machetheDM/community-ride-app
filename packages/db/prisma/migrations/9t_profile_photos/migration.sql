-- A person's own profile photo (threat model PP-1 to PP-6).
--
-- "User"."avatar" has been there since the first migration and nothing ever wrote it. It now
-- holds the photo's key in the private photo store: never an address, never sent to anyone.
--
-- 1. The key must be under the person's own folder. The API reads prescriptions and till slips
--    from the same bucket, so a key pointed at one of those would show it as a profile photo.
-- 2. ride_api may write this column, as one more of the few on "User" it may (9p).
-- 3. ride.delete_account returns this key too, so the file goes with the account.
--
-- Safe for the code already running: it writes null here and nothing else, and it removes
-- whatever keys delete_account returns. An older version cannot remove a key of this kind, and
-- records it in the audit log (account.delete.photo_left).

ALTER TABLE "ride"."User" ADD CONSTRAINT "User_avatar_own_key_check"
  CHECK ("avatar" IS NULL OR "avatar" ~ ('^people/' || "id" || '/[a-f0-9]{32}\.(jpg|png|webp)$'));

DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ride_api') THEN
    GRANT UPDATE ("avatar") ON "ride"."User" TO ride_api;
  END IF;
END
$grants$;

-- As in 9q_reports_blocks_terms, with the profile photo among the keys. Its grants stay.
CREATE OR REPLACE FUNCTION "ride".delete_account(p_user TEXT)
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
    UNION ALL
    SELECT "avatar" FROM "ride"."User" WHERE "id" = p_user AND "avatar" IS NOT NULL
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

  -- A report about a pharmacy order can hold health information: its words go with the order. The
  -- reason and the outcome stay (ADR 0021).
  UPDATE "ride"."TripReport" t SET "noteEnc" = NULL, "contentEnc" = NULL, "updatedAt" = CURRENT_TIMESTAMP
    FROM "ride"."Errand" e WHERE t."errandId" = e."id" AND e."customerId" = p_user AND e."kind" = 'PHARMACY';

  UPDATE "ride"."TripRequest" SET "checkInCodeEnc" = NULL, "updatedAt" = CURRENT_TIMESTAMP WHERE "customerId" = p_user;
  -- A request for an event long past must not sit in a pool.
  UPDATE "ride"."TripRequest" SET "status" = 'CANCELLED', "updatedAt" = CURRENT_TIMESTAMP
   WHERE "customerId" = p_user AND "status" IN ('WAITING', 'CONFIRMING');

  UPDATE "ride"."Rating" SET "comment" = NULL WHERE "raterId" = p_user;
  DELETE FROM "ride"."SupportMessage" m USING "ride"."SupportTicket" t WHERE m."ticketId" = t."id" AND t."userId" = p_user;
  DELETE FROM "ride"."SupportTicket" WHERE "userId" = p_user;
  DELETE FROM "ride"."Notification" WHERE "userId" = p_user;
  DELETE FROM "ride"."UserBlock" WHERE "blockerUserId" = p_user OR "blockedUserId" = p_user;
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
