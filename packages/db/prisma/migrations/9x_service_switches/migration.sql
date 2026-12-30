-- Rides and event trips each have a switch (ADR 0024). Both start off: deliveries launch first, until
-- there are drivers (the owner, 30 December 2026). An admin turns them on in the portal's Settings.
CREATE TABLE "ride"."ServiceSwitch" (
    "service" TEXT NOT NULL,
    "isOn" BOOLEAN NOT NULL DEFAULT false,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ServiceSwitch_pkey" PRIMARY KEY ("service"),
    CONSTRAINT "ServiceSwitch_known" CHECK ("service" IN ('RIDES', 'EVENT_TRIPS'))
);

INSERT INTO "ride"."ServiceSwitch" ("service") VALUES ('RIDES'), ('EVENT_TRIPS');

DO $grants$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ride_api') THEN
    GRANT SELECT ("service", "isOn") ON TABLE "ride"."ServiceSwitch" TO ride_api;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'ride_portal') THEN
    GRANT SELECT ON TABLE "ride"."ServiceSwitch" TO ride_portal;
    GRANT UPDATE ("isOn", "updatedById", "updatedAt") ON TABLE "ride"."ServiceSwitch" TO ride_portal;
  END IF;
END
$grants$;
