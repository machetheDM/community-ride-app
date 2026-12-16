-- The platform fee is 30% (the owner's decision, 15 December 2026). Only the column default
-- changes: existing pricing rows are configuration, set by the seed locally and by an admin
-- in a deployment, and are left as they are. Safe for code already running.
ALTER TABLE "ride"."PricingConfig" ALTER COLUMN "platformFeePercent" SET DEFAULT 30;
