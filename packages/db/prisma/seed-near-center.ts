/**
 * Puts the demo data where the testers' phones are, and adds what the events
 * lane needs (docs/phone-testing.md).
 *
 * The rest of the seed creates its stores and demo trips around a default centre. A phone in
 * another town would see no store it can order from and no trip near it. Given a
 * centre (DEV_CENTER, "lat,lng"; the seed's default when unset), this section:
 *  - moves the demo complex, the four stores, the demo order and the demo ride
 *    around that centre;
 *  - adds a partner venue, a published event a week ahead with a SYNTHETIC
 *    poster from the poster reader's evaluation set, and two pickup points;
 *  - adds a minibus operator, and gives both drivers the four operator
 *    documents, VERIFIED, so they can take event group trips.
 *
 * Every value is fake and labelled: names start with "TEST" or "Demo", document
 * numbers start with "DEMO-", and no ID number is realistic (AGENTS.md
 * Refusals). Places match the API's Maps stand-in (apps/api/src/lib/maps-standin.ts),
 * so a place a tester picks in the app is a place the seed put something.
 * Safe to run again: every row is upserted by a fixed id, and the event moves a
 * week ahead each time.
 */
import { readFileSync } from "fs";
import path from "path";
import type { PrismaClient } from "../src/generated/prisma/index";
import { encryptField, protectIdNumber } from "../src/crypto";
import { sanitizePoster } from "../src/poster";

interface LatLng {
  lat: number;
  lng: number;
}

const DEFAULT_CENTER: LatLng = { lat: -26.265, lng: 27.859 };

export function seedCenter(env: Record<string, string | undefined> = process.env): LatLng {
  const [lat, lng] = (env.DEV_CENTER ?? "").split(",").map((s) => Number(s.trim()));
  if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= -35.5 && lat <= -21.5 && lng >= 15.5 && lng <= 33.5) {
    return { lat, lng };
  }
  return DEFAULT_CENTER;
}

/** The same formula as the API's Maps stand-in, so both agree on where a place is. */
function offset(from: LatLng, bearing: number, km: number): LatLng {
  const R = 6371;
  const d = km / R;
  const b = (bearing * Math.PI) / 180;
  const lat1 = (from.lat * Math.PI) / 180;
  const lng1 = (from.lng * Math.PI) / 180;
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(b));
  const lng2 = lng1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat2));
  return { lat: Number(((lat2 * 180) / Math.PI).toFixed(6)), lng: Number(((lng2 * 180) / Math.PI).toFixed(6)) };
}

const DOCUMENT_KINDS = ["DRIVING_PERMIT", "OPERATING_LICENCE", "VEHICLE_LICENCE", "INSURANCE"] as const;

/** 18:00 in South Africa (UTC+2), `days` from now. */
function sastEvening(days: number): Date {
  const d = new Date(Date.now() + days * 86_400_000);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 16, 0));
}

export async function seedNearCenter(prisma: PrismaClient, center: LatLng = seedCenter()): Promise<string[]> {
  const done: string[] = [];

  // ── Stores and demo trips, moved to the centre ─────────────────
  // Positions match the stand-in's TEST places: the complex is "TEST Shopping Complex".
  const complexAt = offset(center, 45, 0.4);
  await prisma.complex.update({ where: { id: "complex-demo-junction" }, data: complexAt });
  const stores: [string, LatLng][] = [
    ["store-mamas-kitchen", offset(complexAt, 0, 0.05)],
    ["store-townsquare-grocery", offset(complexAt, 180, 0.05)],
    ["store-pharm24", offset(center, 90, 1.8)],
    ["store-kasi-fashion", offset(center, 300, 1.4)],
  ];
  for (const [id, at] of stores) await prisma.store.updateMany({ where: { id }, data: at });
  const home = offset(center, 225, 0.9);
  await prisma.order.updateMany({ where: { id: "order-demo-001" }, data: { deliveryLat: home.lat, deliveryLng: home.lng } });
  const rank = offset(center, 0, 1.2);
  await prisma.ride.updateMany({
    where: { id: "ride-demo-001" },
    data: { pickupLat: center.lat, pickupLng: center.lng, dropoffLat: rank.lat, dropoffLng: rank.lng },
  });
  done.push(`stores, the complex and the demo trips around ${center.lat}, ${center.lng}`);

  // ── The minibus operator ───────────────────────────────────────
  const admin = await prisma.user.findUniqueOrThrow({ where: { phone: "+27810000000" } });
  const bongani = await prisma.user.upsert({
    where: { phone: "+27820000005" },
    update: {},
    create: { phone: "+27820000005", name: "Bongani Minibus", isVerified: true, role: "DRIVER" },
  });
  const minibusDriver =
    (await prisma.driver.findUnique({ where: { userId: bongani.id } })) ??
    (await prisma.driver.create({
      data: {
        userId: bongani.id,
        licenseNumber: "DL-DEMO-0002",
        ...protectIdNumber("DEMO-DRIVER-ID-0002"),
        isApproved: true,
        isOnline: false,
        rating: 4.6,
        currentLat: center.lat,
        currentLng: center.lng,
      },
    }));
  if (!(await prisma.vehicle.findUnique({ where: { driverId: minibusDriver.id } }))) {
    await prisma.vehicle.create({
      data: {
        driverId: minibusDriver.id,
        type: "MINIBUS",
        seats: 15,
        make: "Toyota",
        model: "Quantum",
        year: 2019,
        color: "White",
        licensePlate: "DEMO 003",
        isApproved: true,
      },
    });
  }
  done.push("1 minibus operator (Bongani Minibus, +27820000005, 15-seat Toyota Quantum DEMO 003)");

  // ── Operator documents, verified, for both drivers ─────────────
  const sipho = await prisma.user.findUniqueOrThrow({ where: { phone: "+27820000002" } });
  const now = new Date();
  const nextYear = new Date(now.getTime() + 365 * 86_400_000);
  for (const user of [sipho, bongani]) {
    for (const kind of DOCUMENT_KINDS) {
      const reference = `DEMO-${kind}-${user.phone.slice(-4)}`;
      await prisma.operatorDocument.upsert({
        where: { userId_kind: { userId: user.id, kind } },
        update: { status: "VERIFIED", expiresOn: nextYear, verifiedById: admin.id, verifiedAt: now },
        create: {
          userId: user.id,
          kind,
          referenceEnc: encryptField(reference),
          referenceLast4: reference.slice(-4),
          expiresOn: nextYear,
          status: "VERIFIED",
          verifiedById: admin.id,
          verifiedAt: now,
        },
      });
    }
  }
  done.push("4 verified operator documents each for Sipho and Bongani (DEMO- numbers)");

  // ── A partner venue, its event, and pickup points ──────────────
  const venueAt = offset(center, 110, 11.5);
  const venue = await prisma.venue.upsert({
    where: { slug: "test-resort" },
    update: venueAt,
    create: {
      name: "TEST Resort (events)",
      slug: "test-resort",
      kind: "RESORT",
      address: "TEST Resort, development stand-in address",
      ...venueAt,
      contactName: "Demo Venue Contact",
      agreementAt: now,
      agreementNote: "Demo partner agreement for phone testing; not a real venue.",
    },
  });

  const posterFile = path.resolve(__dirname, "../../poster-reader/eval/posters/normal-01.png");
  const poster = sanitizePoster(readFileSync(posterFile));
  if (!poster.ok) throw new Error(`Demo poster rejected: ${poster.reason}`);
  const startsAt = sastEvening(7);
  const event = await prisma.event.upsert({
    where: { id: "event-demo-phone-test" },
    update: { startsAt, endsAt: new Date(startsAt.getTime() + 6 * 3_600_000), status: "PUBLISHED" },
    create: {
      id: "event-demo-phone-test",
      venueId: venue.id,
      title: "Demo Summer Jam",
      slug: "demo-summer-jam",
      description: "A demo event for phone testing. Not a real event.",
      startsAt,
      endsAt: new Date(startsAt.getTime() + 6 * 3_600_000),
      ticketInfo: "Demo: Early bird R100 | Gate R150",
      status: "PUBLISHED",
      posterBytes: new Uint8Array(poster.bytes),
      posterType: poster.type,
      posterSha256: poster.sha256,
      publishedAt: now,
      createdById: admin.id,
    },
  });

  for (const [id, name, bearing, km] of [
    ["pickup-test-taxi-rank", "TEST Taxi Rank pickup", 0, 1.2],
    ["pickup-test-complex", "TEST Shopping Complex pickup", 45, 0.4],
  ] as const) {
    const at = offset(center, bearing, km);
    await prisma.pickupPoint.upsert({
      where: { id },
      update: at,
      create: { id, name, address: `${name}, development stand-in address`, ...at },
    });
  }
  done.push(`1 partner venue (TEST Resort), the published event "${event.title}" on ${startsAt.toISOString().slice(0, 10)}, 2 pickup points`);

  return done;
}
