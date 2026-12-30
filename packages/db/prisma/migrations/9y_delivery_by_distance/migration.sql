-- A delivery past the first kilometres costs more (the owner, 30 December 2026): nothing extra up to
-- 3 km, R5 for each further km or part of one, and no delivery past 6 km. Added once per order. One row
-- of settings, which an admin changes in the portal.
CREATE TABLE "ride"."DeliveryDistance" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "freeKm" DOUBLE PRECISION NOT NULL DEFAULT 3,
    "feePerKm" DECIMAL(10,2) NOT NULL DEFAULT 5,
    "maxKm" DOUBLE PRECISION NOT NULL DEFAULT 6,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeliveryDistance_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "DeliveryDistance_one_row" CHECK ("id" = 'default'),
    CONSTRAINT "DeliveryDistance_sane" CHECK ("freeKm" >= 0 AND "maxKm" >= "freeKm" AND "maxKm" > 0 AND "maxKm" <= 30 AND "feePerKm" >= 0 AND "feePerKm" <= 100)
);
INSERT INTO "ride"."DeliveryDistance" ("id") VALUES ('default');

-- The part of the fee that is for distance; null on orders placed before this. Safe for the code already
-- running: it is nullable, and `Order` is granted as a table.
ALTER TABLE "ride"."Order" ADD COLUMN "deliveryDistanceFee" DECIMAL(10,2);

DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ride_api') THEN
    GRANT SELECT ("id", "freeKm", "feePerKm", "maxKm") ON TABLE "ride"."DeliveryDistance" TO ride_api;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ride_portal') THEN
    GRANT SELECT ON TABLE "ride"."DeliveryDistance" TO ride_portal;
    GRANT UPDATE ("freeKm", "feePerKm", "maxKm", "updatedById", "updatedAt") ON TABLE "ride"."DeliveryDistance" TO ride_portal;
  END IF;
END
$grants$;
