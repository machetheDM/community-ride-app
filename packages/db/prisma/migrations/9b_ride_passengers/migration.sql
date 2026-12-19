-- R1 and R2 of the owner's requests (docs/backlog/2026-12-17-owner-requests.md).
--
-- R1, travelling with others: how many people a ride is for, and the group discount the driver
-- chose when accepting it (0 when none). The fare stored at booking is the full price for all of
-- them; the amount paid is derived from it and the discount, never stored as a second truth.
-- The discount's size is configuration, on PricingConfig, so an admin can change it.
--
-- R2, use my current location: a note the customer types when the pickup has no name, such as
-- "blue gate next to the spaza".
--
-- Columns with defaults on existing tables: safe for the code already running, which neither reads
-- nor writes them. No new table, so no grant (ADR 0012).
ALTER TABLE "ride"."Ride"
  ADD COLUMN "passengers" INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN "groupDiscountPercent" DOUBLE PRECISION NOT NULL DEFAULT 0,
  ADD COLUMN "pickupNote" TEXT,
  ADD CONSTRAINT "Ride_passengers_check" CHECK ("passengers" BETWEEN 1 AND 15),
  ADD CONSTRAINT "Ride_groupDiscountPercent_check" CHECK ("groupDiscountPercent" >= 0 AND "groupDiscountPercent" < 100),
  ADD CONSTRAINT "Ride_discount_needs_group_check" CHECK ("groupDiscountPercent" = 0 OR "passengers" >= 2);

ALTER TABLE "ride"."PricingConfig"
  ADD COLUMN "groupDiscountPercent" DOUBLE PRECISION NOT NULL DEFAULT 30,
  ADD CONSTRAINT "PricingConfig_groupDiscountPercent_check" CHECK ("groupDiscountPercent" >= 0 AND "groupDiscountPercent" < 100);
