-- The delivery fee grows with the number of items, at a falling rate (backlog R4, approved by
-- the owner on 17 December 2026). The discount steps are settings on the pricing row, with the
-- approved defaults: 40% for two items, 5% more for each further item, up to 60%.
--
-- Additive only, so it is safe for the code already running: the new pricing columns have
-- defaults, and the order columns are nullable (orders placed before this have no breakdown).
-- No grant changes: both tables are already granted to ride_api and ride_portal (8_db_roles).
ALTER TABLE "ride"."PricingConfig"
  ADD COLUMN "itemDiscountTwoPercent" DOUBLE PRECISION NOT NULL DEFAULT 40,
  ADD COLUMN "itemDiscountStepPercent" DOUBLE PRECISION NOT NULL DEFAULT 5,
  ADD COLUMN "itemDiscountMaxPercent" DOUBLE PRECISION NOT NULL DEFAULT 60;

ALTER TABLE "ride"."Order"
  ADD COLUMN "deliveryBaseFee" DECIMAL(10,2),
  ADD COLUMN "deliveryItemCount" INTEGER,
  ADD COLUMN "deliveryDiscountPercent" DOUBLE PRECISION;
