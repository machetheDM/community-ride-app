-- When drivers and scooter riders are online (the owner's decision, 28 December 2026; threat model OC-12).
--
-- The owner's dashboard compares this with waiting requests, to say when there are too few drivers.
-- "Driver"."isOnline" cannot: it holds only the present, and it stays true when someone closes the
-- app without going offline. So a period also keeps when the app was last heard from, and one that
-- went quiet for 15 minutes ends there.
--
--   * Times only. No position is kept here, ever.
--   * ride_api may only call ride.note_online: it can neither read the history nor write a time.
--   * ride_portal reads it for the owner's dashboard. ride_prune deletes what is past retention
--     (PRUNE_RETENTION.onlinePeriodMs in packages/db/src/prune.ts).
--   * Deleting an account deletes its periods, by a trigger on "User"."deletedAt" rather than a new
--     copy of ride.delete_account.
--
-- Additive only: safe for the code already running.

CREATE TABLE "ride"."OnlinePeriod" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" "ride"."MemberKind" NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "lastSeenAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3),

    CONSTRAINT "OnlinePeriod_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "OnlinePeriod_userId_fkey" FOREIGN KEY ("userId") REFERENCES "ride"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "OnlinePeriod_userId_startedAt_idx" ON "ride"."OnlinePeriod"("userId", "startedAt");
CREATE INDEX "OnlinePeriod_lastSeenAt_idx" ON "ride"."OnlinePeriod"("lastSeenAt");
-- One open period a person. Prisma's schema has no WHERE, so it is written here.
CREATE UNIQUE INDEX "OnlinePeriod_one_open" ON "ride"."OnlinePeriod"("userId") WHERE "endedAt" IS NULL;

-- Brings a person's open period in line with their own online switch, as it is in the database now.
-- It takes no state from the caller: a list request answered while the person goes offline would
-- otherwise open a period that nothing closes.
CREATE FUNCTION "ride".note_online(p_user TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = "ride", pg_temp
AS $fn$
DECLARE
  -- The columns hold UTC without a zone, whatever the session's zone is.
  v_now TIMESTAMP(3) := clock_timestamp() AT TIME ZONE 'UTC';
  v_quiet CONSTANT INTERVAL := INTERVAL '15 minutes';
  v_role TEXT;
  v_online BOOLEAN;
  v_open "ride"."OnlinePeriod"%ROWTYPE;
BEGIN
  SELECT "role"::text INTO v_role FROM "ride"."User" WHERE "id" = p_user AND "deletedAt" IS NULL;
  -- The share lock makes going offline wait for this, or this see it.
  IF v_role = 'DRIVER' THEN
    SELECT "isOnline" INTO v_online FROM "ride"."Driver" WHERE "userId" = p_user FOR SHARE;
  ELSIF v_role = 'RIDER' THEN
    SELECT "isOnline" INTO v_online FROM "ride"."Rider" WHERE "userId" = p_user FOR SHARE;
  END IF;

  SELECT * INTO v_open FROM "ride"."OnlinePeriod" WHERE "userId" = p_user AND "endedAt" IS NULL FOR UPDATE;
  IF FOUND THEN
    IF v_open."lastSeenAt" < v_now - v_quiet THEN
      UPDATE "ride"."OnlinePeriod" SET "endedAt" = "lastSeenAt" WHERE "id" = v_open."id";
    ELSIF COALESCE(v_online, false) THEN
      -- The app asks every few seconds; a minute is as fine as anybody needs.
      IF v_open."lastSeenAt" < v_now - INTERVAL '1 minute' THEN
        UPDATE "ride"."OnlinePeriod" SET "lastSeenAt" = v_now WHERE "id" = v_open."id";
      END IF;
      RETURN;
    ELSE
      UPDATE "ride"."OnlinePeriod" SET "lastSeenAt" = v_now, "endedAt" = v_now WHERE "id" = v_open."id";
    END IF;
  END IF;

  IF COALESCE(v_online, false) THEN
    INSERT INTO "ride"."OnlinePeriod" ("id", "userId", "kind", "startedAt", "lastSeenAt")
    VALUES (gen_random_uuid()::text, p_user, v_role::"ride"."MemberKind", v_now, v_now)
    ON CONFLICT ("userId") WHERE "endedAt" IS NULL DO NOTHING;
  END IF;
END
$fn$;

CREATE FUNCTION "ride".forget_online_periods()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = "ride", pg_temp
AS $fn$
BEGIN
  DELETE FROM "ride"."OnlinePeriod" WHERE "userId" = NEW."id";
  RETURN NULL;
END
$fn$;

CREATE TRIGGER "User_forget_online_periods"
  AFTER UPDATE OF "deletedAt" ON "ride"."User"
  FOR EACH ROW WHEN (NEW."deletedAt" IS NOT NULL)
  EXECUTE FUNCTION "ride".forget_online_periods();

REVOKE ALL ON FUNCTION "ride".note_online(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION "ride".forget_online_periods() FROM PUBLIC;

DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ride_api') THEN
    GRANT EXECUTE ON FUNCTION "ride".note_online(TEXT) TO ride_api;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ride_portal') THEN
    GRANT SELECT ON TABLE "ride"."OnlinePeriod" TO ride_portal;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ride_prune') THEN
    GRANT SELECT ("id", "lastSeenAt"), DELETE ON TABLE "ride"."OnlinePeriod" TO ride_prune;
  END IF;
END
$grants$;
