-- Shopper and pharmacy errands (backlog R9 and R10, ADR 0017, threat model ER-1 to ER-14).
--
-- 1. "Errand" and its lines, slips and messages; "ShopperPrice" (the step-1 estimate's
--    records, never listed); "ShopperProfile"; "PayeeAccount" (encrypted); "ErrandConfig"
--    with the owner's fees of 20 December 2026.
-- 2. "Store"."isPharmacy" and "Order"."errandId": an errand's delivery leg is an ordinary
--    order and delivery, so dispatch, handover codes and the rider's fee are reused.
-- 3. ride.dispatch_errand: the one way the portal (which has no INSERT on "Order" or
--    "Delivery") creates that leg, and only for a PACKED errand with none yet.
-- 4. ride.close_errand_delivery: when an admin closes a stuck errand, the portal (which has no
--    UPDATE on "Delivery") frees its rider and cancels its order, only for a closed errand.
-- 5. One open errand per customer, held by a partial unique index: a count before the insert
--    let lists sent at the same moment all through.
-- 6. Grants (ADR 0012).
-- 7. Errand Agents are their own operator role (the owner's decision, 20 December 2026), joined
--    through the R6 Members flow: role and member kind ERRAND_AGENT, register_member_user
--    allows it, and "FeeSchedule" gains a "plan" so agents have their own versioned plan
--    (R300 to join, R100 a month).
--
-- Additive only: new enum values, types, tables, nullable or defaulted columns, a function
-- replaced with a wider one, and grants.

ALTER TYPE "ride"."UserRole" ADD VALUE 'ERRAND_AGENT';
ALTER TYPE "ride"."MemberKind" ADD VALUE 'ERRAND_AGENT';

ALTER TABLE "ride"."FeeSchedule" ADD COLUMN "plan" TEXT NOT NULL DEFAULT 'STANDARD';
ALTER TABLE "ride"."FeeSchedule" ADD CONSTRAINT "FeeSchedule_plan_check" CHECK ("plan" IN ('STANDARD', 'ERRAND_AGENT'));
DROP INDEX IF EXISTS "ride"."FeeSchedule_effectiveFrom_idx";
CREATE INDEX "FeeSchedule_plan_effectiveFrom_idx" ON "ride"."FeeSchedule"("plan", "effectiveFrom");

-- The Errand Agents' first plan: the owner's decision of 20 December 2026.
INSERT INTO "ride"."FeeSchedule" ("id", "joiningFee", "adminFeeMonthly", "effectiveFrom", "note", "plan")
VALUES ('fee-errand-agent-2026-12', 300, 100, CURRENT_TIMESTAMP, 'Errand Agents: the owner''s decision of 20 December 2026', 'ERRAND_AGENT');

CREATE OR REPLACE FUNCTION "ride".register_member_user(p_id TEXT, p_phone TEXT, p_name TEXT, p_role TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = "ride", pg_temp
AS $fn$
BEGIN
  IF p_role IS NULL OR p_role NOT IN ('DRIVER', 'RIDER', 'ERRAND_AGENT') THEN
    RAISE EXCEPTION 'register_member_user adds drivers, scooter riders and errand agents only' USING ERRCODE = '42501';
  END IF;
  INSERT INTO "ride"."User" ("id", "phone", "name", "role", "isVerified", "updatedAt")
  VALUES (p_id, p_phone, p_name, p_role::"ride"."UserRole", false, CURRENT_TIMESTAMP);
END
$fn$;
REVOKE ALL ON FUNCTION "ride".register_member_user(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;

CREATE TYPE "ride"."ErrandKind" AS ENUM ('SHOPPER', 'PHARMACY');
CREATE TYPE "ride"."ErrandStatus" AS ENUM ('REQUESTED', 'ACCEPTED', 'DEPOSIT_CONFIRMED', 'PACKED', 'DELIVERED', 'CANCELLED', 'DECLINED');
CREATE TYPE "ride"."ErrandItemStatus" AS ENUM ('PENDING', 'FOUND', 'NOT_FOUND', 'ASKED');
CREATE TYPE "ride"."ErrandAuthor" AS ENUM ('CUSTOMER', 'PHARMACY');

ALTER TABLE "ride"."Store" ADD COLUMN "isPharmacy" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ride"."Order" ADD COLUMN "errandId" TEXT;

CREATE TABLE "ride"."Errand" (
    "id" TEXT NOT NULL,
    "kind" "ride"."ErrandKind" NOT NULL,
    "status" "ride"."ErrandStatus" NOT NULL DEFAULT 'REQUESTED',
    "customerId" TEXT NOT NULL,
    "payeeUserId" TEXT,
    "complexId" TEXT,
    "pickupStoreId" TEXT NOT NULL,
    "deliveryAddress" TEXT NOT NULL,
    "deliveryLat" DOUBLE PRECISION NOT NULL,
    "deliveryLng" DOUBLE PRECISION NOT NULL,
    "addressNote" TEXT,
    "requestEnc" TEXT,
    "needsPrescription" BOOLEAN NOT NULL DEFAULT false,
    "scriptKey" TEXT,
    "scriptCheckedAt" TIMESTAMP(3),
    "scriptCheckedById" TEXT,
    "callRequiredAt" TIMESTAMP(3),
    "callDoneAt" TIMESTAMP(3),
    "storeCount" INTEGER NOT NULL DEFAULT 0,
    "goodsEstimate" DECIMAL(10,2),
    "depositDue" DECIMAL(10,2),
    "shopperFee" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "serviceFee" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "deliveryFee" DECIMAL(10,2) NOT NULL,
    "orderLimit" DECIMAL(10,2) NOT NULL,
    "depositPercent" INTEGER NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "depositConfirmedAt" TIMESTAMP(3),
    "packedAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    "balanceConfirmedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "declineReason" TEXT,
    "agentPricedAt" TIMESTAMP(3),
    "closeReason" TEXT,
    "closedById" TEXT,
    "depositReturnDue" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Errand_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ride"."ErrandItem" (
    "id" TEXT NOT NULL,
    "errandId" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "position" INTEGER NOT NULL,
    "status" "ride"."ErrandItemStatus" NOT NULL DEFAULT 'PENDING',
    "estimate" DECIMAL(10,2),
    "pricePaid" DECIMAL(10,2),
    "question" TEXT,
    "answer" TEXT,
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ErrandItem_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ride"."ErrandSlip" (
    "id" TEXT NOT NULL,
    "errandId" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "photoKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ErrandSlip_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ride"."ShopperPrice" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "itemKey" TEXT NOT NULL,
    "unitPrice" DECIMAL(10,2) NOT NULL,
    "errandItemId" TEXT NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ShopperPrice_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ride"."ShopperProfile" (
    "userId" TEXT NOT NULL,
    "isApproved" BOOLEAN NOT NULL DEFAULT false,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ShopperProfile_pkey" PRIMARY KEY ("userId")
);

CREATE TABLE "ride"."PayeeAccount" (
    "userId" TEXT NOT NULL,
    "detailsEnc" TEXT NOT NULL,
    "last4" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PayeeAccount_pkey" PRIMARY KEY ("userId")
);

CREATE TABLE "ride"."ErrandMessage" (
    "id" TEXT NOT NULL,
    "errandId" TEXT NOT NULL,
    "author" "ride"."ErrandAuthor" NOT NULL,
    "authorUserId" TEXT NOT NULL,
    "bodyEnc" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ErrandMessage_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ride"."ErrandConfig" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "shopperFeeBase" DECIMAL(10,2) NOT NULL DEFAULT 10,
    "shopperFeeBigListStores" INTEGER NOT NULL DEFAULT 3,
    "shopperFeeBigListPercent" INTEGER NOT NULL DEFAULT 40,
    "pharmacyServiceFee" DECIMAL(10,2) NOT NULL DEFAULT 10,
    "orderLimit" DECIMAL(10,2) NOT NULL DEFAULT 600,
    "depositPercent" INTEGER NOT NULL DEFAULT 50,
    "minCompletedJobs" INTEGER NOT NULL DEFAULT 1,
    "feesSetAt" TIMESTAMP(3),
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ErrandConfig_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Order_errandId_key" ON "ride"."Order"("errandId");
CREATE INDEX "Errand_status_kind_idx" ON "ride"."Errand"("status", "kind");
CREATE INDEX "Errand_customerId_createdAt_idx" ON "ride"."Errand"("customerId", "createdAt");
CREATE INDEX "Errand_payeeUserId_status_idx" ON "ride"."Errand"("payeeUserId", "status");
CREATE INDEX "ErrandItem_errandId_idx" ON "ride"."ErrandItem"("errandId");
CREATE UNIQUE INDEX "ErrandSlip_photoKey_key" ON "ride"."ErrandSlip"("photoKey");
CREATE INDEX "ErrandSlip_errandId_idx" ON "ride"."ErrandSlip"("errandId");
CREATE UNIQUE INDEX "ShopperPrice_errandItemId_key" ON "ride"."ShopperPrice"("errandItemId");
CREATE INDEX "ShopperPrice_storeId_itemKey_recordedAt_idx" ON "ride"."ShopperPrice"("storeId", "itemKey", "recordedAt");
CREATE INDEX "ErrandMessage_errandId_createdAt_idx" ON "ride"."ErrandMessage"("errandId", "createdAt");

ALTER TABLE "ride"."Order" ADD CONSTRAINT "Order_errandId_fkey" FOREIGN KEY ("errandId") REFERENCES "ride"."Errand"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ride"."Errand" ADD CONSTRAINT "Errand_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "ride"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ride"."Errand" ADD CONSTRAINT "Errand_payeeUserId_fkey" FOREIGN KEY ("payeeUserId") REFERENCES "ride"."User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ride"."ErrandItem" ADD CONSTRAINT "ErrandItem_errandId_fkey" FOREIGN KEY ("errandId") REFERENCES "ride"."Errand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ride"."ErrandSlip" ADD CONSTRAINT "ErrandSlip_errandId_fkey" FOREIGN KEY ("errandId") REFERENCES "ride"."Errand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ride"."ShopperProfile" ADD CONSTRAINT "ShopperProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "ride"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ride"."PayeeAccount" ADD CONSTRAINT "PayeeAccount_userId_fkey" FOREIGN KEY ("userId") REFERENCES "ride"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ride"."ErrandMessage" ADD CONSTRAINT "ErrandMessage_errandId_fkey" FOREIGN KEY ("errandId") REFERENCES "ride"."Errand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Hand-written: amounts never negative, a sane deposit share.
ALTER TABLE "ride"."ErrandItem" ADD CONSTRAINT "ErrandItem_quantity_check" CHECK ("quantity" BETWEEN 1 AND 99);
ALTER TABLE "ride"."ErrandItem" ADD CONSTRAINT "ErrandItem_pricePaid_check" CHECK ("pricePaid" IS NULL OR "pricePaid" >= 0);
ALTER TABLE "ride"."ErrandConfig" ADD CONSTRAINT "ErrandConfig_depositPercent_check" CHECK ("depositPercent" BETWEEN 1 AND 100);
-- No deposit is ever R0: until every line has a price there is no deposit at all (null).
ALTER TABLE "ride"."Errand" ADD CONSTRAINT "Errand_depositDue_check" CHECK ("depositDue" IS NULL OR "depositDue" > 0);
-- One open errand per customer. Hand-written: Prisma's schema cannot say WHERE.
CREATE UNIQUE INDEX "Errand_one_open_per_customer" ON "ride"."Errand"("customerId")
  WHERE "status" IN ('REQUESTED', 'ACCEPTED', 'DEPOSIT_CONFIRMED', 'PACKED');
ALTER TABLE "ride"."ErrandConfig" ADD CONSTRAINT "ErrandConfig_minCompletedJobs_check" CHECK ("minCompletedJobs" BETWEEN 0 AND 50);
ALTER TABLE "ride"."ErrandConfig" ADD CONSTRAINT "ErrandConfig_amounts_check" CHECK ("shopperFeeBase" >= 0 AND "shopperFeeBigListStores" >= 1 AND "shopperFeeBigListPercent" BETWEEN 0 AND 500 AND "pharmacyServiceFee" >= 0 AND "orderLimit" > 0);

-- The settings row: the owner's fees of 20 December 2026 (R10 an order, 40% more from three
-- stores, R10 pharmacy service fee), so "feesSetAt" is set.
INSERT INTO "ride"."ErrandConfig" ("id", "feesSetAt", "updatedAt") VALUES ('default', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP);

-- The delivery leg. SECURITY DEFINER so the portal can create it for a sealed pharmacy
-- errand without INSERT on "Order" or "Delivery"; it refuses any errand that is not PACKED
-- or already has its order. The handover code arrives encrypted by the caller.
CREATE FUNCTION "ride".dispatch_errand(p_errand TEXT, p_order TEXT, p_delivery TEXT, p_code_enc TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = "ride", pg_temp
AS $fn$
DECLARE
  e "ride"."Errand"%ROWTYPE;
BEGIN
  SELECT * INTO e FROM "ride"."Errand" WHERE "id" = p_errand FOR UPDATE;
  IF NOT FOUND OR e."status" <> 'PACKED' THEN
    RAISE EXCEPTION 'dispatch_errand needs a packed errand' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM "ride"."Order" WHERE "errandId" = p_errand) THEN
    RAISE EXCEPTION 'this errand already has its delivery' USING ERRCODE = '23505';
  END IF;
  INSERT INTO "ride"."Order" ("id", "customerId", "storeId", "status", "subtotal", "deliveryFee", "total",
    "deliveryAddress", "deliveryLat", "deliveryLng", "paymentMethod", "confirmedAt", "readyAt", "errandId", "updatedAt")
  VALUES (p_order, e."customerId", e."pickupStoreId", 'READY_FOR_PICKUP', 0, e."deliveryFee", e."deliveryFee",
    e."deliveryAddress", e."deliveryLat", e."deliveryLng", 'CASH', CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, p_errand, CURRENT_TIMESTAMP);
  INSERT INTO "ride"."Delivery" ("id", "orderId", "status", "handoverCodeEnc", "updatedAt")
  VALUES (p_delivery, p_order, 'PENDING', p_code_enc, CURRENT_TIMESTAMP);
END
$fn$;

REVOKE ALL ON FUNCTION "ride".dispatch_errand(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;

-- Ends the delivery leg of an errand an admin has closed: the delivery fails, so its rider is
-- free for other work, and the order is cancelled. It refuses an errand that is not closed.
CREATE FUNCTION "ride".close_errand_delivery(p_errand TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = "ride", pg_temp
AS $fn$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM "ride"."Errand" WHERE "id" = p_errand AND "status" = 'CANCELLED' AND "closeReason" IS NOT NULL) THEN
    RAISE EXCEPTION 'close_errand_delivery needs an errand an admin has closed' USING ERRCODE = '42501';
  END IF;
  UPDATE "ride"."Delivery" d
     SET "status" = 'FAILED', "failedAt" = CURRENT_TIMESTAMP, "failReason" = 'Closed by our team', "updatedAt" = CURRENT_TIMESTAMP
    FROM "ride"."Order" o
   WHERE o."id" = d."orderId" AND o."errandId" = p_errand AND d."status" NOT IN ('DELIVERED', 'FAILED');
  UPDATE "ride"."Order"
     SET "status" = 'CANCELLED', "cancelledAt" = CURRENT_TIMESTAMP, "cancelledBy" = 'ADMIN',
         "cancelReason" = 'Errand closed by our team', "updatedAt" = CURRENT_TIMESTAMP
   WHERE "errandId" = p_errand AND "status" NOT IN ('DELIVERED', 'CANCELLED');
END
$fn$;

REVOKE ALL ON FUNCTION "ride".close_errand_delivery(TEXT) FROM PUBLIC;

DO $grants$
DECLARE
  g record;
  r text;
BEGIN
  FOR g IN
    SELECT * FROM (VALUES
      ('ride_api',    'SELECT, INSERT, UPDATE', 'Errand'),
      ('ride_api',    'SELECT, INSERT, UPDATE', 'ErrandItem'),
      ('ride_api',    'SELECT, INSERT',         'ErrandSlip'),
      ('ride_api',    'SELECT, INSERT',         'ShopperPrice'),
      ('ride_api',    'SELECT',                 'ShopperProfile'),
      ('ride_api',    'SELECT, INSERT, UPDATE', 'PayeeAccount'),
      ('ride_api',    'SELECT, INSERT',         'ErrandMessage'),
      ('ride_api',    'SELECT',                 'ErrandConfig'),
      -- The pharmacy's side and the admin's: no ErrandItem, slips or prices (ER-3).
      ('ride_portal', 'SELECT, UPDATE',         'Errand'),
      ('ride_portal', 'SELECT, INSERT, UPDATE', 'ShopperProfile'),
      ('ride_portal', 'SELECT, INSERT, UPDATE', 'PayeeAccount'),
      ('ride_portal', 'SELECT, INSERT',         'ErrandMessage'),
      ('ride_portal', 'SELECT, UPDATE',         'ErrandConfig')
    ) AS t(role, privileges, tbl)
  LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = g.role) THEN
      EXECUTE format('GRANT %s ON TABLE "ride".%I TO %I', g.privileges, g.tbl, g.role);
    END IF;
  END LOOP;
  FOREACH r IN ARRAY ARRAY['ride_api', 'ride_portal'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION "ride".dispatch_errand(TEXT, TEXT, TEXT, TEXT) TO %I', r);
    END IF;
  END LOOP;
  -- Closing is the admin's, in the portal only.
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ride_portal') THEN
    GRANT EXECUTE ON FUNCTION "ride".close_errand_delivery(TEXT) TO "ride_portal";
  END IF;
END
$grants$;
