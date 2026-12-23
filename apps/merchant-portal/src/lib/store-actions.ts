"use server";

import { revalidatePath } from "next/cache";
import { registerStore, setStoreApproval, setStoreKind } from "@ride/db/stores";
import { prisma } from "./prisma";
import { sessionWith } from "./session";
import { requestIp } from "./audit";
import type { FormState } from "./event-actions";
import { parseStoreApprovalForm, parseStoreForm, parseStoreKindForm } from "./store-form";

/**
 * Adding a store and its owner, and showing it to customers (threat model OC-7).
 * Every export is a public POST endpoint: each checks its capability from the
 * database session, parses its form, and leaves the work and its audit row to
 * `@ride/db/stores`, which the integration suite runs as `ride_portal`.
 */

const NOT_ALLOWED: FormState = { error: "Not authenticated" };

function refresh() {
  for (const path of ["/dashboard/stores", "/dashboard/complexes"]) revalidatePath(path);
}

export async function registerStoreAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await sessionWith("stores.register");
  if (!session) return NOT_ALLOWED;
  const parsed = parseStoreForm(Object.fromEntries(formData));
  if (!parsed.ok) return { errors: parsed.errors };
  const result = await registerStore(prisma, parsed.value, { userId: session.userId, role: session.role }, await requestIp());
  if (!result.ok) return { error: result.error };
  refresh();
  return { ok: true, id: result.value.storeId };
}

export async function setStoreKindAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await sessionWith("stores.register");
  if (!session) return NOT_ALLOWED;
  const parsed = parseStoreKindForm(Object.fromEntries(formData));
  if (!parsed.ok) return { errors: parsed.errors };
  const result = await setStoreKind(prisma, parsed.value, { userId: session.userId, role: session.role }, await requestIp());
  if (!result.ok) return { error: result.error };
  refresh();
  return { ok: true };
}

export async function setStoreApprovalAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const session = await sessionWith("stores.approve");
  if (!session) return NOT_ALLOWED;
  const parsed = parseStoreApprovalForm(Object.fromEntries(formData));
  if (!parsed.ok) return { error: "Store not found" };
  const result = await setStoreApproval(prisma, parsed.value, { userId: session.userId, role: session.role }, await requestIp());
  if (!result.ok) return { error: result.error };
  refresh();
  return { ok: true };
}
