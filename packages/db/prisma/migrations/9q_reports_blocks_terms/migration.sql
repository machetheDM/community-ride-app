-- Reporting and blocking wherever people write to each other, and the terms they accept first
-- (ADR 0021, threat model MS-1 to MS-8; Google Play's user generated content policy).
--
-- 1. "TripReport" also covers a list or pharmacy order ("errandId") and a store's order
--    ("orderId"), says which kind of person it is about, and may hold an encrypted copy of what
--    was written.
-- 2. "UserBlock": one person blocked another. Undone by a date.
-- 3. "TermsAcceptance": who accepted which version, when. Only ever added to.
-- 4. ride.delete_account also erases blocks, and the words of reports about a pharmacy order.
--
-- Safe for the code already running: it writes none of the new columns, and every row it writes
-- still names exactly one trip.

ALTER TYPE "ride"."ReportCategory" ADD VALUE 'OFFENSIVE_MESSAGE' BEFORE 'OTHER';

CREATE TYPE "ride"."ReportAbout" AS ENUM ('CUSTOMER', 'DRIVER', 'RIDER', 'AGENT', 'PHARMACY', 'STORE');

ALTER TABLE "ride"."TripReport"
  ADD COLUMN "about" "ride"."ReportAbout",
  ADD COLUMN "errandId" TEXT,
  ADD COLUMN "orderId" TEXT,
  ADD COLUMN "contentEnc" TEXT,
  ADD COLUMN "contentAt" TIMESTAMP(3),
  ALTER COLUMN "noteEnc" DROP NOT NULL;

-- Hand-written: a report is about exactly one job.
ALTER TABLE "ride"."TripReport" DROP CONSTRAINT "TripReport_one_trip_check";
ALTER TABLE "ride"."TripReport" ADD CONSTRAINT "TripReport_one_job_check"
  CHECK (num_nonnulls("rideId", "tripRequestId", "errandId", "orderId") = 1);

CREATE UNIQUE INDEX "TripReport_reporterUserId_errandId_reportedUserId_key" ON "ride"."TripReport"("reporterUserId", "errandId", "reportedUserId");
CREATE UNIQUE INDEX "TripReport_reporterUserId_orderId_reportedUserId_key" ON "ride"."TripReport"("reporterUserId", "orderId", "reportedUserId");
ALTER TABLE "ride"."TripReport" ADD CONSTRAINT "TripReport_errandId_fkey" FOREIGN KEY ("errandId") REFERENCES "ride"."Errand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ride"."TripReport" ADD CONSTRAINT "TripReport_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "ride"."Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "ride"."UserBlock" (
    "id" TEXT NOT NULL,
    "blockerUserId" TEXT NOT NULL,
    "blockedUserId" TEXT NOT NULL,
    "about" "ride"."ReportAbout" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "UserBlock_pkey" PRIMARY KEY ("id"),
    -- Hand-written: nobody blocks themselves.
    CONSTRAINT "UserBlock_not_self_check" CHECK ("blockerUserId" <> "blockedUserId")
);
CREATE INDEX "UserBlock_blockerUserId_endedAt_idx" ON "ride"."UserBlock"("blockerUserId", "endedAt");
CREATE INDEX "UserBlock_blockedUserId_endedAt_idx" ON "ride"."UserBlock"("blockedUserId", "endedAt");
-- Hand-written: one open block per pair. Prisma's schema has no WHERE on an index.
CREATE UNIQUE INDEX "UserBlock_one_open_per_pair" ON "ride"."UserBlock"("blockerUserId", "blockedUserId") WHERE "endedAt" IS NULL;
ALTER TABLE "ride"."UserBlock" ADD CONSTRAINT "UserBlock_blockerUserId_fkey" FOREIGN KEY ("blockerUserId") REFERENCES "ride"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ride"."UserBlock" ADD CONSTRAINT "UserBlock_blockedUserId_fkey" FOREIGN KEY ("blockedUserId") REFERENCES "ride"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "ride"."TermsAcceptance" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "app" TEXT NOT NULL,
    "acceptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TermsAcceptance_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "TermsAcceptance_app_check" CHECK ("app" IN ('customer', 'driver', 'portal'))
);
CREATE UNIQUE INDEX "TermsAcceptance_userId_version_key" ON "ride"."TermsAcceptance"("userId", "version");
ALTER TABLE "ride"."TermsAcceptance" ADD CONSTRAINT "TermsAcceptance_userId_fkey" FOREIGN KEY ("userId") REFERENCES "ride"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- As in 9o_delete_account, with two additions: the words of pharmacy reports, and blocks. Its grants stay.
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

DO $grants$
DECLARE
  g record;
BEGIN
  FOR g IN
    SELECT * FROM (VALUES
      ('ride_api',    'SELECT, INSERT, UPDATE ("endedAt")', 'UserBlock'),
      ('ride_api',    'SELECT, INSERT',                     'TermsAcceptance'),
      -- The pharmacist's desk: a reply to someone who blocked is refused, a report and the terms are written.
      ('ride_portal', 'SELECT',                             'UserBlock'),
      ('ride_portal', 'SELECT, INSERT',                     'TermsAcceptance'),
      ('ride_portal', 'INSERT',                             'TripReport')
    ) AS t(role, privileges, tbl)
  LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = g.role) THEN
      EXECUTE format('GRANT %s ON TABLE "ride".%I TO %I', g.privileges, g.tbl, g.role);
    END IF;
  END LOOP;
END
$grants$;
