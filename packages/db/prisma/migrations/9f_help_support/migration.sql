-- The support chat (ADR 0013): help articles a person wrote and approved, and the
-- tickets people send to our team when no article answers them. Additive only, so it
-- is safe for the code already running.

-- CreateEnum
CREATE TYPE "ride"."HelpAudience" AS ENUM ('CUSTOMER', 'OPERATOR', 'BOTH');

-- CreateEnum
CREATE TYPE "ride"."HelpArticleStatus" AS ENUM ('DRAFT', 'APPROVED');

-- CreateEnum
CREATE TYPE "ride"."SupportTicketStatus" AS ENUM ('OPEN', 'ANSWERED', 'CLOSED');

-- CreateEnum
CREATE TYPE "ride"."SupportAuthor" AS ENUM ('USER', 'STAFF');

-- CreateTable
CREATE TABLE "ride"."HelpArticle" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "examples" TEXT[],
    "audience" "ride"."HelpAudience" NOT NULL DEFAULT 'BOTH',
    "status" "ride"."HelpArticleStatus" NOT NULL DEFAULT 'DRAFT',
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "updatedById" TEXT,
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HelpArticle_pkey" PRIMARY KEY ("id"),
    -- Hand-written: an approved article always says who approved it and when.
    CONSTRAINT "HelpArticle_approved_check" CHECK ("status" <> 'APPROVED' OR ("approvedById" IS NOT NULL AND "approvedAt" IS NOT NULL))
);

-- CreateTable
CREATE TABLE "ride"."SupportTicket" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "audience" "ride"."HelpAudience" NOT NULL,
    "status" "ride"."SupportTicketStatus" NOT NULL DEFAULT 'OPEN',
    "lastMessageAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedById" TEXT,
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SupportTicket_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ride"."SupportMessage" (
    "id" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "author" "ride"."SupportAuthor" NOT NULL,
    "authorUserId" TEXT NOT NULL,
    "bodyEnc" TEXT NOT NULL,
    "articleId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SupportMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "HelpArticle_slug_key" ON "ride"."HelpArticle"("slug");

-- CreateIndex
CREATE INDEX "HelpArticle_status_audience_idx" ON "ride"."HelpArticle"("status", "audience");

-- CreateIndex
CREATE INDEX "SupportTicket_userId_lastMessageAt_idx" ON "ride"."SupportTicket"("userId", "lastMessageAt");

-- CreateIndex
CREATE INDEX "SupportTicket_status_lastMessageAt_idx" ON "ride"."SupportTicket"("status", "lastMessageAt");

-- CreateIndex
CREATE INDEX "SupportMessage_ticketId_createdAt_idx" ON "ride"."SupportMessage"("ticketId", "createdAt");

-- AddForeignKey
ALTER TABLE "ride"."SupportTicket" ADD CONSTRAINT "SupportTicket_userId_fkey" FOREIGN KEY ("userId") REFERENCES "ride"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ride"."SupportMessage" ADD CONSTRAINT "SupportMessage_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "ride"."SupportTicket"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ride"."SupportMessage" ADD CONSTRAINT "SupportMessage_articleId_fkey" FOREIGN KEY ("articleId") REFERENCES "ride"."HelpArticle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Grants (ADR 0012): the same pattern as 8_db_roles, each grant only if its role exists.
-- The API reads approved articles (the route filters on status; the role cannot write
-- an article at all), opens tickets and appends messages. The portal writes and
-- approves articles, answers and closes tickets. No role may delete or edit a message.
DO $grants$
DECLARE
  g record;
BEGIN
  FOR g IN
    SELECT * FROM (VALUES
      ('ride_api',    'SELECT',                 'HelpArticle'),
      ('ride_api',    'SELECT, INSERT, UPDATE', 'SupportTicket'),
      ('ride_api',    'SELECT, INSERT',         'SupportMessage'),
      ('ride_portal', 'SELECT, INSERT, UPDATE', 'HelpArticle'),
      ('ride_portal', 'SELECT, UPDATE',         'SupportTicket'),
      ('ride_portal', 'SELECT, INSERT',         'SupportMessage')
    ) AS t(role, privileges, tbl)
  LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = g.role) THEN
      EXECUTE format('GRANT %s ON TABLE "ride".%I TO %I', g.privileges, g.tbl, g.role);
    END IF;
  END LOOP;
END
$grants$;
