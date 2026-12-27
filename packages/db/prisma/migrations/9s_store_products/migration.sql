-- A store's products, added and edited in the portal (threat model OC-10).
--
-- Until now only the seed made a product, so a store added in the portal could never be shown.
-- ride_portal gets the columns its screens write and no others:
--   * never "imageUrl", which the public store page shows: a photo reaches customers only through
--     "ProductPhoto" and an admin's approval (UP-4);
--   * never "storeId" on a change, so a product cannot move to another store;
--   * no DELETE: an order's lines point at the product, so it is taken off sale instead.
--
-- Safe for the code already running: nothing existing changes.

DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ride_portal') THEN
    GRANT INSERT ("id", "storeId", "categoryId", "name", "description", "price", "isAvailable", "stock", "createdAt", "updatedAt")
      ON "ride"."Product" TO ride_portal;
    GRANT UPDATE ("name", "description", "price", "isAvailable", "stock", "updatedAt")
      ON "ride"."Product" TO ride_portal;
  ELSE
    RAISE NOTICE 'Role ride_portal does not exist; its grants on Product are skipped.';
  END IF;
END
$grants$;
