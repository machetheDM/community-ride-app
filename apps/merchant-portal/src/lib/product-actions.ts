"use server";

import { revalidatePath } from "next/cache";
import { addProduct, editProduct, setProductOnSale, type ProductScope } from "@ride/db/products";
import { can } from "./access";
import { prisma } from "./prisma";
import { sessionFor, type PortalSession } from "./session";
import { requestIp } from "./audit";
import type { FormState } from "./event-actions";
import { parseOnSaleForm, parseProductEditForm, parseProductForm } from "./product-form";

/**
 * A store's products (threat model OC-10). Every export is a public POST
 * endpoint: each works out from the database session whose stores it may touch,
 * parses its form, and leaves the work and its audit row to `@ride/db/products`.
 */

const NOT_ALLOWED: FormState = { error: "Not authenticated" };

/** An admin may help any store; a store owner only their own. */
async function signedIn(): Promise<{ session: PortalSession; scope: ProductScope } | null> {
  const session = await sessionFor("any");
  if (!session) return null;
  if (can(session, "stores.products")) return { session, scope: { anyStore: true } };
  return session.merchantId ? { session, scope: { merchantId: session.merchantId } } : null;
}

function refresh() {
  for (const path of ["/dashboard/products", "/dashboard/stores", "/dashboard/store"]) revalidatePath(path);
  revalidatePath("/dashboard/stores/[id]", "page");
}

/** An id that does not parse has no field to sit under, so it is said beside the button. */
function refused(errors: Record<string, string>): FormState {
  return { errors, error: errors.storeId ?? errors.productId };
}

export async function addProductAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const who = await signedIn();
  if (!who) return NOT_ALLOWED;
  const parsed = parseProductForm(Object.fromEntries(formData));
  if (!parsed.ok) return refused(parsed.errors);
  const result = await addProduct(prisma, who.scope, parsed.value, who.session, await requestIp());
  if (!result.ok) return { error: result.error };
  refresh();
  return { ok: true, id: result.value.productId };
}

export async function editProductAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const who = await signedIn();
  if (!who) return NOT_ALLOWED;
  const parsed = parseProductEditForm(Object.fromEntries(formData));
  if (!parsed.ok) return refused(parsed.errors);
  const result = await editProduct(prisma, who.scope, parsed.value, who.session, await requestIp());
  if (!result.ok) return { error: result.error };
  refresh();
  return { ok: true };
}

export async function setProductOnSaleAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const who = await signedIn();
  if (!who) return NOT_ALLOWED;
  const parsed = parseOnSaleForm(Object.fromEntries(formData));
  if (!parsed.ok) return refused(parsed.errors);
  const result = await setProductOnSale(prisma, who.scope, parsed.value, who.session, await requestIp());
  if (!result.ok) return { error: result.error };
  refresh();
  return { ok: true };
}
