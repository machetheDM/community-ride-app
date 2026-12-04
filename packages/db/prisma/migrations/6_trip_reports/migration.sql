-- Trip reports (threat model PL-4, ADR 0011): a participant reports another on a
-- group trip or a ride; an admin resolves it, and may hold the reported operator.
-- The note is stored encrypted by the application (packages/db/src/crypto.ts).

-- CreateEnum
CREATE TYPE "ride"."ReportSide" AS ENUM ('PASSENGER', 'OPERATOR');

-- CreateEnum
CREATE TYPE "ride"."ReportCategory" AS ENUM ('UNSAFE_DRIVING', 'WRONG_VEHICLE', 'HARASSMENT', 'THREAT_OR_VIOLENCE', 'PAYMENT_DISPUTE', 'NO_SHOW', 'OTHER');

-- CreateEnum
CREATE TYPE "ride"."ReportStatus" AS ENUM ('OPEN', 'UPHELD', 'NOT_UPHELD');

-- CreateTable
CREATE TABLE "ride"."TripReport" (
    "id" TEXT NOT NULL,
    "reporterUserId" TEXT NOT NULL,
    "reportedUserId" TEXT NOT NULL,
    "side" "ride"."ReportSide" NOT NULL,
    "rideId" TEXT,
    "tripRequestId" TEXT,
    "groupTripId" TEXT,
    "category" "ride"."ReportCategory" NOT NULL,
    "noteEnc" TEXT NOT NULL,
    "status" "ride"."ReportStatus" NOT NULL DEFAULT 'OPEN',
    "holdsOperator" BOOLEAN NOT NULL DEFAULT false,
    "heldById" TEXT,
    "heldAt" TIMESTAMP(3),
    "resolutionNote" TEXT,
    "resolvedById" TEXT,
    "resolvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TripReport_pkey" PRIMARY KEY ("id"),
    -- Hand-written: a report is about exactly one trip, a ride or a group-trip seat.
    CONSTRAINT "TripReport_one_trip_check" CHECK (("rideId" IS NULL) <> ("tripRequestId" IS NULL)),
    -- Hand-written: nobody reports themselves.
    CONSTRAINT "TripReport_not_self_check" CHECK ("reporterUserId" <> "reportedUserId")
);

-- CreateIndex
CREATE INDEX "TripReport_status_createdAt_idx" ON "ride"."TripReport"("status", "createdAt");

-- CreateIndex
CREATE INDEX "TripReport_reportedUserId_holdsOperator_idx" ON "ride"."TripReport"("reportedUserId", "holdsOperator");

-- CreateIndex
CREATE INDEX "TripReport_reporterUserId_createdAt_idx" ON "ride"."TripReport"("reporterUserId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "TripReport_reporterUserId_rideId_key" ON "ride"."TripReport"("reporterUserId", "rideId");

-- CreateIndex
CREATE UNIQUE INDEX "TripReport_reporterUserId_tripRequestId_key" ON "ride"."TripReport"("reporterUserId", "tripRequestId");

-- AddForeignKey
ALTER TABLE "ride"."TripReport" ADD CONSTRAINT "TripReport_reporterUserId_fkey" FOREIGN KEY ("reporterUserId") REFERENCES "ride"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ride"."TripReport" ADD CONSTRAINT "TripReport_reportedUserId_fkey" FOREIGN KEY ("reportedUserId") REFERENCES "ride"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ride"."TripReport" ADD CONSTRAINT "TripReport_rideId_fkey" FOREIGN KEY ("rideId") REFERENCES "ride"."Ride"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ride"."TripReport" ADD CONSTRAINT "TripReport_tripRequestId_fkey" FOREIGN KEY ("tripRequestId") REFERENCES "ride"."TripRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ride"."TripReport" ADD CONSTRAINT "TripReport_groupTripId_fkey" FOREIGN KEY ("groupTripId") REFERENCES "ride"."GroupTrip"("id") ON DELETE SET NULL ON UPDATE CASCADE;
