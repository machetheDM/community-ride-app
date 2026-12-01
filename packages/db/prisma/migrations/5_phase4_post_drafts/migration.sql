-- Phase 4.7: drafted Facebook posts, approved by a person (docs/PLAN.md 4.7, ADR 0009).
-- A draft is a ModelCall row (feature "post.draft") with the hash of the event details
-- it was drafted from; an approval is an EventPost row holding exactly the text approved.

-- AlterTable
ALTER TABLE "ride"."ModelCall" ADD COLUMN "inputSha256" TEXT;

-- CreateTable
CREATE TABLE "ride"."EventPost" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "modelCallId" TEXT,
    "text" TEXT NOT NULL,
    "shareUrl" TEXT NOT NULL,
    "detailsSha256" TEXT NOT NULL,
    "approvedById" TEXT NOT NULL,
    "approvedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EventPost_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EventPost_eventId_approvedAt_idx" ON "ride"."EventPost"("eventId", "approvedAt");

-- AddForeignKey
ALTER TABLE "ride"."EventPost" ADD CONSTRAINT "EventPost_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "ride"."Event"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ride"."EventPost" ADD CONSTRAINT "EventPost_modelCallId_fkey" FOREIGN KEY ("modelCallId") REFERENCES "ride"."ModelCall"("id") ON DELETE SET NULL ON UPDATE CASCADE;
