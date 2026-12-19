-- Product photos (backlog R3; threat model UP-1 to UP-5). A store uploads up to five photos
-- per product in the portal; each stays PENDING, and hidden from customers, until an admin
-- approves it. The bytes live in the photo store (packages/db/src/photo-store.ts), never in a
-- public bucket; this table holds where they are and what state they are in.
--
-- Safe for code already running: a new table and type, nothing existing changes.

-- CreateEnum
CREATE TYPE "ride"."ProductPhotoStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'REMOVED');

-- CreateTable
CREATE TABLE "ride"."ProductPhoto" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "byteSize" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "status" "ride"."ProductPhotoStatus" NOT NULL DEFAULT 'PENDING',
    "uploadedById" TEXT NOT NULL,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "rejectReason" TEXT,
    "removedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProductPhoto_pkey" PRIMARY KEY ("id"),
    -- Hand-written: the three types the upload accepts, and the 2 MB limit, hold in the
    -- database too, whatever writes the row.
    CONSTRAINT "ProductPhoto_type_check" CHECK ("contentType" IN ('image/jpeg', 'image/png', 'image/webp')),
    CONSTRAINT "ProductPhoto_size_check" CHECK ("byteSize" > 0 AND "byteSize" <= 2097152)
);

-- CreateIndex
CREATE UNIQUE INDEX "ProductPhoto_storageKey_key" ON "ride"."ProductPhoto"("storageKey");

-- CreateIndex
CREATE INDEX "ProductPhoto_productId_status_position_idx" ON "ride"."ProductPhoto"("productId", "status", "position");

-- CreateIndex
CREATE INDEX "ProductPhoto_status_createdAt_idx" ON "ride"."ProductPhoto"("status", "createdAt");

-- AddForeignKey
ALTER TABLE "ride"."ProductPhoto" ADD CONSTRAINT "ProductPhoto_productId_fkey" FOREIGN KEY ("productId") REFERENCES "ride"."Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Grants (ADR 0012): the API only reads (the store page lists approved photos and serves
-- them); the portal uploads, reorders, removes and reviews. Neither deletes a row.
DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ride_api') THEN
    GRANT SELECT ON "ride"."ProductPhoto" TO ride_api;
  ELSE
    RAISE NOTICE 'Role ride_api does not exist; its grant on ProductPhoto is skipped.';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ride_portal') THEN
    GRANT SELECT, INSERT, UPDATE ON "ride"."ProductPhoto" TO ride_portal;
  ELSE
    RAISE NOTICE 'Role ride_portal does not exist; its grants on ProductPhoto are skipped.';
  END IF;
END
$grants$;
