import { createPrismaClient } from "@ride/db";
import { savePayeeAccount } from "@ride/db/errand-ops";
import { createRide, createStore, createUser, prisma, type TestUser } from "./helpers";
import { throwawayDatabaseUrl } from "./guard";

/** Fixtures the errand suites share (ADR 0017). Every value is obviously fake. */

/** A client signed in as the portal's role, so its grants are proved with its steps. */
export function portalClient() {
  const url = new URL(throwawayDatabaseUrl());
  url.searchParams.set("options", "-c role=ride_portal");
  return createPrismaClient({ connectionString: url.toString() });
}

/** A 1×1 PNG: enough for the type check from bytes. */
export const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
export const ACCOUNT = { bank: "Test Bank", accountHolder: "Test Payee", accountNumber: "0000123456", branchCode: "000000" };
/** The pharmacist's approval: they applied the exclusions (question 25). */
export const APPROVED = { exclusionsApplied: true };
export const HERE = { deliveryAddress: "1 Test Street, Fakecity", deliveryLat: -26.201, deliveryLng: 28.041 };

/** A customer with one completed ride: Errand Agent lists need a completed job (question 22). */
export async function knownCustomer(): Promise<TestUser> {
  const customer = await createUser();
  await createRide(customer.userId, { status: "COMPLETED" });
  return customer;
}

export async function twoStoreComplex() {
  const first = await createStore({ complex: { fee: "18.00" } });
  const second = await createStore();
  const complexId = (await prisma.store.findUniqueOrThrow({ where: { id: first.storeId } })).complexId as string;
  await prisma.store.update({ where: { id: second.storeId }, data: { complexId } });
  return { complexId, a: first.storeId, b: second.storeId };
}

/** An approved Errand Agent: their own role and team, not a rider (the owner's decision). */
export async function shopper(): Promise<TestUser> {
  const agent = await createUser("ERRAND_AGENT");
  await prisma.shopperProfile.create({ data: { userId: agent.userId, isApproved: true } });
  return agent;
}

/** The one partner pharmacy, with its account saved as `ride_portal`. */
export async function createPharmacy(portal: ReturnType<typeof portalClient>) {
  const { storeId } = await createStore();
  await prisma.store.updateMany({ where: { isPharmacy: true }, data: { isPharmacy: false } });
  const store = await prisma.store.update({ where: { id: storeId }, data: { isPharmacy: true }, select: { merchant: { select: { userId: true } } } });
  const pharmacist = { userId: store.merchant.userId, role: "MERCHANT" };
  const saved = await savePayeeAccount(portal, pharmacist, ACCOUNT);
  if (!saved.ok) throw new Error(saved.error);
  return { storeId, pharmacist };
}
