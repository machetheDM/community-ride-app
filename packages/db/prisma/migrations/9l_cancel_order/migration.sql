-- One way to cancel a store's order, for the API and the portal alike.
--
-- Before this, a store that cancelled an order a rider had already taken left the delivery
-- ASSIGNED for good: it could not be collected (the order was never ready) or failed (only a
-- collected one can be), and a rider with a delivery open is refused every other job. A cancel
-- from the portal also never gave the stock back, because "ride_portal" cannot write "Product".
--
-- ride.cancel_order does the three writes together, or none of them:
--   1. the order, only from the status the caller read (AGENTS.md rule 7);
--   2. the stock it took, for products that track stock;
--   3. its delivery, ended as FAILED so the rider is free. The reason is a fixed text, which is
--      how the alert knows the rider lost the job to a cancel and did not fail it themselves.
--
-- It is SECURITY DEFINER so the portal needs no UPDATE on "Product" or "Delivery" (ADR 0012).
-- It refuses an errand's order, which moves only with its rider or an admin's close (ADR 0017).
-- Who may cancel, and from which status, stays with the caller (packages/db/src/lifecycle.ts).

CREATE FUNCTION "ride".cancel_order(p_order TEXT, p_from TEXT, p_by TEXT, p_reason TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = "ride", pg_temp
AS $fn$
BEGIN
  IF p_from IS NULL OR p_from IN ('DELIVERED', 'CANCELLED') THEN
    RETURN false;
  END IF;
  -- The delivery first, then the order: the order a rider's own step takes them in.
  PERFORM 1 FROM "ride"."Delivery" WHERE "orderId" = p_order FOR UPDATE;

  UPDATE "ride"."Order"
     SET "status" = 'CANCELLED', "cancelledAt" = CURRENT_TIMESTAMP, "cancelledBy" = p_by,
         "cancelReason" = p_reason, "updatedAt" = CURRENT_TIMESTAMP
   WHERE "id" = p_order AND "status" = p_from::"ride"."OrderStatus" AND "errandId" IS NULL;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  UPDATE "ride"."Product" p
     SET "stock" = p."stock" + i.taken, "updatedAt" = CURRENT_TIMESTAMP
    FROM (SELECT "productId", SUM("quantity")::int AS taken FROM "ride"."OrderItem" WHERE "orderId" = p_order GROUP BY "productId") i
   WHERE p."id" = i."productId" AND p."stock" IS NOT NULL;

  UPDATE "ride"."Delivery"
     SET "status" = 'FAILED', "failedAt" = CURRENT_TIMESTAMP, "failReason" = 'The order was cancelled', "updatedAt" = CURRENT_TIMESTAMP
   WHERE "orderId" = p_order AND "status" NOT IN ('DELIVERED', 'FAILED');
  RETURN true;
END
$fn$;

REVOKE ALL ON FUNCTION "ride".cancel_order(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;

DO $grants$
DECLARE r text;
BEGIN
  FOREACH r IN ARRAY ARRAY['ride_api', 'ride_portal'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION "ride".cancel_order(TEXT, TEXT, TEXT, TEXT) TO %I', r);
    END IF;
  END LOOP;
END
$grants$;

-- Frees any rider already held by an order that was cancelled under them.
UPDATE "ride"."Delivery" d
   SET "status" = 'FAILED', "failedAt" = CURRENT_TIMESTAMP, "failReason" = 'The order was cancelled', "updatedAt" = CURRENT_TIMESTAMP
  FROM "ride"."Order" o
 WHERE o."id" = d."orderId" AND o."status" = 'CANCELLED' AND d."status" NOT IN ('DELIVERED', 'FAILED');
