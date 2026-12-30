import { config } from "dotenv";
import path from "path";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/index";
import { encryptField, protectIdNumber } from "../src/crypto";
import { seedCenter, seedNearCenter } from "./seed-near-center";
// A relative path, not a dependency: the migration image installs @ride/db alone (packages/db/Dockerfile).
import { SEED_ARTICLES } from "../../help-desk/src/seed-articles";
import { seedProductPhotos } from "./seed-photos";
import { seedMembership } from "./seed-membership";

config({ path: path.resolve(__dirname, "../../../.env") });

const adapter = new PrismaPg(process.env.DATABASE_URL!);
const prisma = new PrismaClient({ adapter });

async function main() {
  console.log("🌱 Seeding demo data...");

  // ── Merchant user ──────────────────────────────────────────────
  // One owner with several shops: a real case (a kitchen and a grocery, say), kept so the
  // portal's store filter is exercised. The pharmacy is never one of them; see below.
  const merchantUser =
    (await prisma.user.findUnique({ where: { phone: "+27810000001" } })) ??
    (await prisma.user.create({
      data: { phone: "+27810000001", name: "Demo Merchant", isVerified: true, role: "MERCHANT" },
    }));

  const merchant =
    (await prisma.merchant.findUnique({ where: { userId: merchantUser.id } })) ??
    (await prisma.merchant.create({ data: { userId: merchantUser.id, isApproved: true } }));

  // ── Pharmacist ─────────────────────────────────────────────────
  // The pharmacy has its own login, as it would in life: its orders are health data (POPIA s26,
  // ADR 0017), so no other shop's owner may hold the login that reads them.
  const pharmacistUser =
    (await prisma.user.findUnique({ where: { phone: "+27810000002" } })) ??
    (await prisma.user.create({
      data: { phone: "+27810000002", name: "Demo Pharmacist", isVerified: true, role: "MERCHANT" },
    }));

  const pharmacist =
    (await prisma.merchant.findUnique({ where: { userId: pharmacistUser.id } })) ??
    (await prisma.merchant.create({ data: { userId: pharmacistUser.id, isApproved: true } }));

  // ── Shopping complex ───────────────────────────────────────────
  // A made-up name: the demo must not read as a partnership with a real mall.
  // Two of the four stores are in it; the other two stay stand-alone, so both
  // kinds of store are exercised.
  const complex = await prisma.complex.upsert({
    where: { slug: "demo-junction" },
    update: {},
    create: {
      id: "complex-demo-junction",
      name: "Demo Junction Shopping Centre",
      slug: "demo-junction",
      address: "1 Demo Junction Rd, Demo Township",
      lat: -26.272,
      lng: 27.875,
      deliveryRadiusKm: 8,
      deliveryFee: "18",
    },
  });

  // ── Store 1: Mama's Kitchen ────────────────────────────────────
  const kitchen = await prisma.store.upsert({
    where: { id: "store-mamas-kitchen" },
    update: { isApproved: true, isOpen: true, complexId: complex.id },
    create: {
      id: "store-mamas-kitchen",
      merchantId: merchant.id,
      complexId: complex.id,
      name: "Mama's Kitchen",
      description: "Home-cooked African meals delivered fresh to your door.",
      phone: "+27810000001",
      address: "12 Demo Street, Demo Township",
      lat: -26.265,
      lng: 27.859,
      isOpen: true,
      isApproved: true,
      openTime: "08:00",
      closeTime: "20:00",
      deliveryFee: "20",
      minimumOrder: "50",
      rating: 4.7,
    },
  });

  const foodCat = await prisma.storeCategory.upsert({
    where: { id: "cat-food-mains" },
    update: {},
    create: { id: "cat-food-mains", storeId: kitchen.id, name: "Food" },
  });

  const sidesCat = await prisma.storeCategory.upsert({
    where: { id: "cat-food-sides" },
    update: {},
    create: { id: "cat-food-sides", storeId: kitchen.id, name: "Sides & Drinks" },
  });

  const kitchenProducts = [
    { id: "prod-pap-vleis", name: "Pap & Vleis", description: "Soft pap with braai beef and gravy", price: "65", categoryId: foodCat.id },
    { id: "prod-chakalaka", name: "Chakalaka Plate", description: "Spicy bean relish with rice", price: "45", categoryId: foodCat.id },
    { id: "prod-mogodu", name: "Mogodu (Tripe)", description: "Traditional slow-cooked tripe", price: "70", categoryId: foodCat.id },
    { id: "prod-chicken-feet", name: "Walkie Talkies", description: "Grilled chicken feet & heads", price: "35", categoryId: foodCat.id },
    { id: "prod-amasi", name: "Amasi (Sour Milk)", description: "Traditional fermented milk, 500ml", price: "18", categoryId: sidesCat.id },
    { id: "prod-mageu", name: "Mageu", description: "Non-alcoholic fermented drink, 1L", price: "22", categoryId: sidesCat.id },
  ];

  for (const p of kitchenProducts) {
    await prisma.product.upsert({
      where: { id: p.id },
      update: {},
      create: { ...p, storeId: kitchen.id, isAvailable: true },
    });
  }

  // ── Store 2: TownSquare Grocery ────────────────────────────────
  const grocery = await prisma.store.upsert({
    where: { id: "store-townsquare-grocery" },
    update: { isApproved: true, isOpen: true },
    create: {
      id: "store-townsquare-grocery",
      merchantId: merchant.id,
      name: "TownSquare Grocery",
      description: "Your neighbourhood spaza shop — everyday essentials fast.",
      phone: "+27810000001",
      address: "45 Demo Avenue, Demo Township East",
      lat: -26.102,
      lng: 28.099,
      isOpen: true,
      isApproved: true,
      openTime: "06:00",
      closeTime: "22:00",
      deliveryFee: "15",
      minimumOrder: "30",
      rating: 4.3,
    },
  });

  const groceryCat = await prisma.storeCategory.upsert({
    where: { id: "cat-grocery-staples" },
    update: {},
    create: { id: "cat-grocery-staples", storeId: grocery.id, name: "Grocery" },
  });

  const snacksCat = await prisma.storeCategory.upsert({
    where: { id: "cat-grocery-snacks" },
    update: {},
    create: { id: "cat-grocery-snacks", storeId: grocery.id, name: "Snacks & Cool Drinks" },
  });

  const groceryProducts = [
    { id: "prod-ace-pap", name: "ACE Maize Meal 5kg", description: "White maize meal, 5kg bag", price: "55", categoryId: groceryCat.id },
    { id: "prod-sunflower-oil", name: "Sunflower Oil 2L", description: "Pure sunflower cooking oil", price: "48", categoryId: groceryCat.id },
    { id: "prod-eggs-dozen", name: "Free Range Eggs (12)", description: "Large free range eggs", price: "38", categoryId: groceryCat.id },
    { id: "prod-bread-white", name: "Albany White Bread", description: "700g sliced white bread", price: "20", categoryId: groceryCat.id },
    { id: "prod-simba-chips", name: "Simba Chips 36g", description: "Assorted flavours", price: "8", categoryId: snacksCat.id },
    { id: "prod-coke-330", name: "Coca-Cola 330ml", description: "Ice cold Coke can", price: "12", categoryId: snacksCat.id },
    { id: "prod-red-bull", name: "Red Bull 250ml", description: "Energy drink", price: "22", categoryId: snacksCat.id },
  ];

  for (const p of groceryProducts) {
    await prisma.product.upsert({
      where: { id: p.id },
      update: {},
      create: { ...p, storeId: grocery.id, isAvailable: true },
    });
  }

  // ── Store 3: Pharm24 ───────────────────────────────────────────
  const pharmacy = await prisma.store.upsert({
    where: { id: "store-pharm24" },
    // The partner pharmacy (R10, ADR 0017): ordered from its own screen, never as a store,
    // so its products are no longer listed. Open, so the demo can send it an order.
    // A database seeded before 23 December 2026 has it under the shop owner: move it.
    update: { isApproved: true, isOpen: true, isPharmacy: true, merchantId: pharmacist.id, phone: "+27810000002" },
    create: {
      id: "store-pharm24",
      merchantId: pharmacist.id,
      name: "Pharm24",
      description: "Medicines, vitamins & health essentials. Open 24 hours.",
      phone: "+27810000002",
      address: "8 Demo Drive, Demo Township North",
      lat: -26.003,
      lng: 28.224,
      isOpen: true,
      isPharmacy: true,
      isApproved: true,
      openTime: "00:00",
      closeTime: "23:59",
      deliveryFee: "25",
      minimumOrder: "0",
      rating: 4.5,
    },
  });

  const pharmCat = await prisma.storeCategory.upsert({
    where: { id: "cat-pharm-otc" },
    update: {},
    create: { id: "cat-pharm-otc", storeId: pharmacy.id, name: "Pharmacy" },
  });

  const pharmVitCat = await prisma.storeCategory.upsert({
    where: { id: "cat-pharm-vitamins" },
    update: {},
    create: { id: "cat-pharm-vitamins", storeId: pharmacy.id, name: "Vitamins & Supplements" },
  });

  const pharmProducts = [
    { id: "prod-panado", name: "Panado 500mg (24 tabs)", description: "Paracetamol pain relief", price: "32", categoryId: pharmCat.id },
    { id: "prod-rennies", name: "Rennies 36 tabs", description: "Antacid chewable tablets", price: "28", categoryId: pharmCat.id },
    { id: "prod-ors", name: "Oral Rehydration Salts (6pk)", description: "Electrolyte sachets", price: "24", categoryId: pharmCat.id },
    { id: "prod-vit-c", name: "Vitamin C 1000mg (30 tabs)", description: "Immune support", price: "45", categoryId: pharmVitCat.id },
    { id: "prod-vit-d", name: "Vitamin D3 1000IU (60 tabs)", description: "Bone & immune health", price: "55", categoryId: pharmVitCat.id },
  ];

  for (const p of pharmProducts) {
    await prisma.product.upsert({
      where: { id: p.id },
      update: {},
      create: { ...p, storeId: pharmacy.id, isAvailable: true },
    });
  }

  // ── Store 4: Kasi Fashion Hub ──────────────────────────────────
  const fashion = await prisma.store.upsert({
    where: { id: "store-kasi-fashion" },
    update: { isApproved: true, isOpen: true, complexId: complex.id },
    create: {
      id: "store-kasi-fashion",
      merchantId: merchant.id,
      complexId: complex.id,
      name: "Kasi Fashion Hub",
      description: "Streetwear, sneakers and urban fashion from local designers.",
      phone: "+27810000001",
      address: "22 Demo Road, Demo Township West",
      lat: -26.280,
      lng: 27.893,
      isOpen: true,
      isApproved: true,
      openTime: "09:00",
      closeTime: "18:00",
      deliveryFee: "30",
      minimumOrder: "100",
      rating: 4.6,
    },
  });

  const fashionCat = await prisma.storeCategory.upsert({
    where: { id: "cat-fashion-clothing" },
    update: {},
    create: { id: "cat-fashion-clothing", storeId: fashion.id, name: "Fashion" },
  });

  const sneakerCat = await prisma.storeCategory.upsert({
    where: { id: "cat-fashion-sneakers" },
    update: {},
    create: { id: "cat-fashion-sneakers", storeId: fashion.id, name: "Sneakers & Footwear" },
  });

  const fashionProducts = [
    { id: "prod-bucket-hat", name: "Kasi Bucket Hat", description: "Embroidered cotton bucket hat", price: "180", categoryId: fashionCat.id },
    { id: "prod-cargo-pants", name: "Urban Cargo Pants", description: "Multi-pocket cargo, various colours", price: "350", categoryId: fashionCat.id },
    { id: "prod-graphic-tee", name: "SA Graphic Tee", description: "Local artist screen-print t-shirt", price: "220", categoryId: fashionCat.id },
    { id: "prod-takkies-low", name: "Low-Top Canvas Takkies", description: "Classic low-top sneakers", price: "450", categoryId: sneakerCat.id },
    { id: "prod-slides", name: "Kasi Slides", description: "Comfortable foam slides", price: "150", categoryId: sneakerCat.id },
  ];

  for (const p of fashionProducts) {
    await prisma.product.upsert({
      where: { id: p.id },
      update: {},
      create: { ...p, storeId: fashion.id, isAvailable: true },
    });
  }

  // ── Demo Driver ────────────────────────────────────────────────
  const driverUser =
    (await prisma.user.findUnique({ where: { phone: "+27820000002" } })) ??
    (await prisma.user.create({
      data: { phone: "+27820000002", name: "Sipho Driver", isVerified: true, role: "DRIVER" },
    }));

  const driver =
    (await prisma.driver.findUnique({ where: { userId: driverUser.id } })) ??
    (await prisma.driver.create({
      data: {
        userId: driverUser.id,
        licenseNumber: "DL-DEMO-0001",
        // Never a 13-digit number: a realistic one could belong to a real person.
        ...protectIdNumber("DEMO-DRIVER-ID-0001"),
        isApproved: true,
        isOnline: false,
        rating: 4.8,
        currentLat: -26.2041,
        currentLng: 28.0473,
      },
    }));

  const existingVehicle = await prisma.vehicle.findUnique({ where: { driverId: driver.id } });
  if (!existingVehicle) {
    await prisma.vehicle.create({
      data: {
        driverId: driver.id,
        type: "SEDAN",
        make: "Toyota",
        model: "Corolla",
        year: 2020,
        color: "White",
        licensePlate: "DEMO 001",
        isApproved: true,
      },
    });
  }

  // ── Demo Rider ─────────────────────────────────────────────────
  const riderUser =
    (await prisma.user.findUnique({ where: { phone: "+27820000003" } })) ??
    (await prisma.user.create({
      data: { phone: "+27820000003", name: "Thandi Rider", isVerified: true, role: "RIDER" },
    }));

  const rider =
    (await prisma.rider.findUnique({ where: { userId: riderUser.id } })) ??
    (await prisma.rider.create({
      data: {
        userId: riderUser.id,
        ...protectIdNumber("DEMO-RIDER-ID-0001"),
        isApproved: true,
        isOnline: false,
        rating: 4.9,
        currentLat: -26.248,
        currentLng: 27.854,
      },
    }));

  const existingRiderVehicle = await prisma.vehicle.findUnique({ where: { riderId: rider.id } });
  if (!existingRiderVehicle) {
    await prisma.vehicle.create({
      data: {
        riderId: rider.id,
        type: "SCOOTER",
        make: "Honda",
        model: "Wave",
        year: 2021,
        color: "Red",
        licensePlate: "DEMO 002",
        isApproved: true,
      },
    });
  }

  // ── Errands (R9, R10, ADR 0017) ────────────────────────────────
  // A demo Errand Agent, their own team (the owner's decision, 20 December 2026), approved as
  // if through Members; the pharmacist has an obviously fake account for deposits.
  // No real bank detail.
  const agentUser =
    (await prisma.user.findUnique({ where: { phone: "+27820000007" } })) ??
    (await prisma.user.create({ data: { phone: "+27820000007", name: "Lerato Agent", isVerified: true, role: "ERRAND_AGENT" } }));
  await prisma.shopperProfile.upsert({
    where: { userId: agentUser.id },
    update: { isApproved: true },
    create: { userId: agentUser.id, isApproved: true, approvedAt: new Date() },
  });
  const demoAccount = { bank: "DEMO Bank", accountHolder: "Pharm24 (demo)", accountNumber: "000000000001", branchCode: "000000" };
  // An older demo database holds the account and the pharmacy's orders under the shop owner.
  if (!(await prisma.payeeAccount.findUnique({ where: { userId: pharmacistUser.id }, select: { userId: true } }))) {
    await prisma.payeeAccount.updateMany({ where: { userId: merchantUser.id }, data: { userId: pharmacistUser.id } });
  }
  await prisma.errand.updateMany({
    where: { kind: "PHARMACY", pickupStoreId: pharmacy.id, payeeUserId: merchantUser.id },
    data: { payeeUserId: pharmacistUser.id },
  });
  await prisma.payeeAccount.upsert({
    where: { userId: pharmacistUser.id },
    update: {},
    create: { userId: pharmacistUser.id, detailsEnc: encryptField(JSON.stringify(demoAccount)), last4: "0001" },
  });

  // ── Demo Customer ──────────────────────────────────────────────
  const customerUser =
    (await prisma.user.findUnique({ where: { phone: "+27830000004" } })) ??
    (await prisma.user.create({
      data: { phone: "+27830000004", name: "Lerato Customer", isVerified: true, role: "CUSTOMER", walletBalance: "150" },
    }));

  // ── Demo Admin ─────────────────────────────────────────────────
  const adminUser =
    (await prisma.user.findUnique({ where: { phone: "+27810000000" } })) ??
    (await prisma.user.create({
      data: { phone: "+27810000000", name: "Admin User", isVerified: true, role: "ADMIN" },
    }));

  // ── Pricing Configs ────────────────────────────────────────────
  // The delivery fee's item discount (backlog R4, the owner's approved defaults): 40% for two
  // items, 5% more for each further item, up to 60%. Only the "Delivery" row is read; both rows
  // carry it so neither shows a value that differs from the schema default.
  const ITEM_DISCOUNT = { itemDiscountTwoPercent: 40, itemDiscountStepPercent: 5, itemDiscountMaxPercent: 60 };
  // The demo shows everything; the real database starts with both off (ADR 0024).
  for (const service of ["RIDES", "EVENT_TRIPS"]) {
    await prisma.serviceSwitch.upsert({ where: { service }, update: { isOn: true }, create: { service, isOn: true } });
  }
  await prisma.pricingConfig.upsert({
    where: { id: "pricing-standard" },
    // The fee, the group discount (R1) and the delivery item discount (R4) are set again on every
    // seed, so a local database picks up a change to them.
    update: { platformFeePercent: 30, groupDiscountPercent: 30, ...ITEM_DISCOUNT },
    create: {
      id: "pricing-standard",
      name: "Standard Ride",
      baseFare: "15",
      perKmRate: "8",
      perMinuteRate: "1.5",
      minimumFare: "25",
      platformFeePercent: 30,
      groupDiscountPercent: 30,
      ...ITEM_DISCOUNT,
      isActive: true,
    },
  });

  await prisma.pricingConfig.upsert({
    where: { id: "pricing-delivery" },
    update: { platformFeePercent: 30, ...ITEM_DISCOUNT },
    create: {
      id: "pricing-delivery",
      name: "Delivery",
      baseFare: "20",
      perKmRate: "6",
      perMinuteRate: "1",
      minimumFare: "35",
      platformFeePercent: 30,
      ...ITEM_DISCOUNT,
      isActive: true,
    },
  });

  // ── Delivery Zones ─────────────────────────────────────────────
  const zones = [
    { id: "zone-demo-central", name: "Demo Zone Central", fee: "20", lat: -26.265, lng: 27.859, radiusKm: 8 },
    { id: "zone-demo-east", name: "Demo Zone East", fee: "25", lat: -26.102, lng: 28.099, radiusKm: 5 },
    { id: "zone-demo-north", name: "Demo Zone North", fee: "30", lat: -26.003, lng: 28.224, radiusKm: 10 },
  ];

  for (const z of zones) {
    await prisma.deliveryZone.upsert({
      where: { id: z.id },
      update: {},
      create: {
        id: z.id,
        name: z.name,
        feeAmount: z.fee,
        // The schema stores no geometry for a zone yet; the centre and radius are
        // kept as a description until zones become shapes (Phase 2.2).
        description: `About ${z.radiusKm} km around ${z.lat}, ${z.lng}`,
        isActive: true,
      },
    });
  }

  // ── Demo Order ─────────────────────────────────────────────────
  const order = await prisma.order.upsert({
    where: { id: "order-demo-001" },
    update: {},
    create: {
      id: "order-demo-001",
      storeId: kitchen.id,
      customerId: customerUser.id,
      status: "PENDING",
      deliveryAddress: "5 Demo Lane, Demo Township",
      deliveryLat: -26.27,
      deliveryLng: 27.86,
      subtotal: "154",
      deliveryFee: "18", // the complex's fee: Mama's Kitchen is in Demo Junction
      total: "172",
      items: {
        create: [
          { productId: "prod-pap-vleis", quantity: 1, unitPrice: "65", totalPrice: "65" },
          { productId: "prod-mageu", quantity: 2, unitPrice: "22", totalPrice: "44" },
          { productId: "prod-chakalaka", quantity: 1, unitPrice: "45", totalPrice: "45" },
        ],
      },
      // Waiting for a rider. The demo handover code is fixed and published here so
      // the flow can be walked through by hand; a real order's code is random.
      delivery: { create: { handoverCodeEnc: encryptField("2580") } },
    },
  });

  // ── Demo Ride ──────────────────────────────────────────────────
  const ride = await prisma.ride.upsert({
    where: { id: "ride-demo-001" },
    update: {},
    create: {
      id: "ride-demo-001",
      customerId: customerUser.id,
      driverId: driver.id,
      status: "COMPLETED",
      pickupAddress: "Demo Mall, Demo Township",
      dropoffAddress: "Demo Plaza, Demo Township",
      pickupLat: -26.265,
      pickupLng: 27.859,
      dropoffLat: -26.248,
      dropoffLng: 27.854,
      distanceKm: 4.2,
      vehicleType: "SEDAN",
      fareEstimate: "55",
      fareActual: "55",
      durationMinutes: 14,
      completedAt: new Date(Date.now() - 1000 * 60 * 60 * 2),
    },
  });

  // ── Demo Payments ──────────────────────────────────────────────
  await prisma.payment.upsert({
    where: { id: "pay-order-001" },
    update: {},
    create: {
      id: "pay-order-001",
      orderId: order.id,
      userId: customerUser.id,
      amount: order.total,
      method: "CASH",
      status: "PENDING",
      reference: "ORDER-001",
    },
  });

  await prisma.payment.upsert({
    where: { id: "pay-ride-001" },
    update: {},
    create: {
      id: "pay-ride-001",
      rideId: ride.id,
      userId: customerUser.id,
      amount: ride.fareActual ?? ride.fareEstimate,
      method: "WALLET",
      status: "COMPLETED",
      reference: "RIDE-001",
    },
  });

  // ── Help articles (ADR 0013) ───────────────────────────────────
  // APPROVED here so the demo chat has answers. That is the demo's approval, not the
  // owner's: before launch the owner reads each one in the portal (/dashboard/help) and
  // approves it there, and a real deployment starts them as DRAFT. Re-seeding resets the
  // text to the file's, so an edit made in a local portal does not survive a seed.
  for (const a of SEED_ARTICLES) {
    const fields = { title: a.title, body: a.body, examples: a.examples, audience: a.audience };
    await prisma.helpArticle.upsert({
      where: { slug: a.slug },
      update: { ...fields, status: "APPROVED", approvedById: adminUser.id, approvedAt: new Date() },
      create: {
        slug: a.slug,
        ...fields,
        status: "APPROVED",
        createdById: adminUser.id,
        approvedById: adminUser.id,
        approvedAt: new Date(),
      },
    });
  }

  console.log("✅ Seeded:");
  console.log(`   • 1 merchant with three shops (+27810000001)`);
  console.log(`   • 1 pharmacist, for Pharm24 only (+27810000002)`);
  console.log(`   • 1 shopping complex (Demo Junction) holding 2 of the 4 stores`);
  console.log(`   • 4 stores (Mama's Kitchen, TownSquare Grocery, Pharm24, Kasi Fashion Hub)`);
  console.log(`   • 8 categories`);
  console.log(`   • ${kitchenProducts.length + groceryProducts.length + pharmProducts.length + fashionProducts.length} products`);
  console.log(`   • 1 driver (Sipho Driver, +27820000002, White Toyota Corolla DEMO 001)`);
  console.log(`   • 1 rider (Thandi Rider, +27820000003, Red Honda Wave DEMO 002)`);
  console.log(`   • 1 customer (Lerato Customer, +27830000004)`);
  console.log(`   • 1 admin (+27810000000)`);
  console.log(`   • ${SEED_ARTICLES.length} help articles, APPROVED for the demo only (the owner reviews them before launch)`);
  console.log(`   • 2 pricing configs, 3 delivery zones`);
  console.log(`   • 1 demo order waiting for a rider (handover code 2580) + 1 demo ride + 2 payments`);

  // Product photos (backlog R3): our own drawings, two left waiting for the admin's review.
  console.log(`   • ${await seedProductPhotos(prisma, merchantUser.id, adminUser.id)} product photos`);

  // Where the testers' phones are (DEV_CENTER), and the events lane (docs/phone-testing.md).
  for (const line of await seedNearCenter(prisma, seedCenter())) console.log(`   • ${line}`);

  // Membership fees and the launch offer (backlog R6), once every operator exists.
  for (const line of await seedMembership(prisma, adminUser.id)) console.log(`   • ${line}`);
}

main()
  .catch((e) => { console.error("❌ Seed failed:", e); process.exit(1); })
  .finally(() => prisma.$disconnect());
