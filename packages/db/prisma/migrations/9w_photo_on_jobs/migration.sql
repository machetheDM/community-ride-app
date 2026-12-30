-- The people on a running job may see each other's profile photo, once our team has checked it
-- (the owner's decision, 29 December 2026; threat model PP-1, PP-6 to PP-8).
--
-- 1. "User"."avatarForJobsAt": when the person put the photo up knowing that others may see it.
--    A photo saved by an app that said "only you see this photo" has null here and stays private.
-- 2. "ProfilePhotoCheck": what an admin said about one photo, by its key. No row: still waiting.
--    ride_api can only read it, so a fault in the API cannot approve a face.
-- 3. A photo that changes or goes takes its check with it, so an approval never covers another
--    picture. This also covers an account's deletion, which empties "avatar" (ride.delete_account
--    is unchanged). A photo written without a new consent has none: the version before this one
--    writes "avatar" alone, so after a roll-back the consent of the last photo would stay behind.
-- 4. ride_portal writes only through ride.check_profile_photo, which holds the rules: a real
--    admin, never on their own photo, and only the photo they were looking at.
--
-- Additive only: safe for the code already running, which writes "avatar" alone.

CREATE TYPE "ride"."ProfilePhotoDecision" AS ENUM ('APPROVED', 'REJECTED');

ALTER TABLE "ride"."User" ADD COLUMN "avatarForJobsAt" TIMESTAMP(3);

CREATE TABLE "ride"."ProfilePhotoCheck" (
    "userId" TEXT NOT NULL,
    "photoKey" TEXT NOT NULL,
    "decision" "ride"."ProfilePhotoDecision" NOT NULL,
    "reason" TEXT,
    "checkedById" TEXT NOT NULL,
    "checkedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProfilePhotoCheck_pkey" PRIMARY KEY ("userId"),
    CONSTRAINT "ProfilePhotoCheck_userId_fkey" FOREIGN KEY ("userId") REFERENCES "ride"."User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE FUNCTION "ride".forget_photo_check()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = "ride", pg_temp
AS $fn$
BEGIN
  DELETE FROM "ride"."ProfilePhotoCheck" WHERE "userId" = NEW."id";
  IF NEW."avatar" IS NULL OR NEW."avatarForJobsAt" IS NOT DISTINCT FROM OLD."avatarForJobsAt" THEN
    NEW."avatarForJobsAt" := NULL;
  END IF;
  RETURN NEW;
END
$fn$;

CREATE TRIGGER "User_forget_photo_check"
  BEFORE UPDATE OF "avatar" ON "ride"."User"
  FOR EACH ROW WHEN (NEW."avatar" IS DISTINCT FROM OLD."avatar")
  EXECUTE FUNCTION "ride".forget_photo_check();

-- True when the decision was written. An approval needs a photo nobody has decided on; a refusal
-- may also take back an approval, which is how a photo already shown is taken down.
CREATE FUNCTION "ride".check_profile_photo(p_admin TEXT, p_user TEXT, p_key TEXT, p_approve BOOLEAN, p_reason TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = "ride", pg_temp
AS $fn$
DECLARE
  v_now TIMESTAMP(3) := clock_timestamp() AT TIME ZONE 'UTC';
BEGIN
  IF p_admin = p_user OR (NOT p_approve AND COALESCE(p_reason, '') = '') THEN
    RETURN false;
  END IF;
  PERFORM 1 FROM "ride"."User" WHERE "id" = p_admin AND "role" = 'ADMIN' AND "isActive" AND "deletedAt" IS NULL;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  -- Waits for a change of photo on its way, and then sees another key.
  PERFORM 1 FROM "ride"."User"
    WHERE "id" = p_user AND "avatar" = p_key AND "avatarForJobsAt" IS NOT NULL AND "deletedAt" IS NULL
    FOR UPDATE;
  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF p_approve THEN
    INSERT INTO "ride"."ProfilePhotoCheck" ("userId", "photoKey", "decision", "checkedById", "checkedAt")
    VALUES (p_user, p_key, 'APPROVED', p_admin, v_now)
    ON CONFLICT ("userId") DO NOTHING;
  ELSE
    INSERT INTO "ride"."ProfilePhotoCheck" AS c ("userId", "photoKey", "decision", "reason", "checkedById", "checkedAt")
    VALUES (p_user, p_key, 'REJECTED', p_reason, p_admin, v_now)
    ON CONFLICT ("userId") DO UPDATE
      SET "decision" = 'REJECTED', "reason" = p_reason, "checkedById" = p_admin, "checkedAt" = v_now
      WHERE c."decision" = 'APPROVED';
  END IF;
  RETURN FOUND;
END
$fn$;

REVOKE ALL ON FUNCTION "ride".forget_photo_check() FROM PUBLIC;
REVOKE ALL ON FUNCTION "ride".check_profile_photo(TEXT, TEXT, TEXT, BOOLEAN, TEXT) FROM PUBLIC;

DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ride_api') THEN
    GRANT UPDATE ("avatarForJobsAt") ON "ride"."User" TO ride_api;
    -- Not who checked it.
    GRANT SELECT ("userId", "photoKey", "decision", "reason") ON "ride"."ProfilePhotoCheck" TO ride_api;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ride_portal') THEN
    GRANT SELECT ON TABLE "ride"."ProfilePhotoCheck" TO ride_portal;
    GRANT EXECUTE ON FUNCTION "ride".check_profile_photo(TEXT, TEXT, TEXT, BOOLEAN, TEXT) TO ride_portal;
  END IF;
END
$grants$;
