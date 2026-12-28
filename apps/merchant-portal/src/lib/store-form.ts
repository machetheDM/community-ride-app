/**
 * Validation for the admin's "add a store" form (threat model OC-7). Pure, like
 * complex-form.ts: the form posts to a public Server Action, so every field is
 * parsed here rather than trusted from the browser.
 */

import { normaliseSaMobile } from "@ride/db/otp";
import { STORE_KINDS, type RegisterStoreInput, type StoreDetails, type StoreKind } from "@ride/db/stores";
import { SA_BOUNDS } from "./complex-form";
import type { FormResult } from "./event-forms";

/** The select's value for a shop that is in no complex. */
export const STAND_ALONE = "none";

/** A shop none of the app's tiles fits. */
export const OTHER_KIND = "Other";

function storeKind(raw: string): StoreKind | null {
  return STORE_KINDS.find((k) => k === raw) ?? null;
}

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const RANDS = /^\d{1,4}(\.\d{1,2})?$/;

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function degrees(raw: string, min: number, max: number): number | null {
  const n = Number(raw);
  return raw !== "" && Number.isFinite(n) && n >= min && n <= max ? n : null;
}

/** A shop may give a landline, so any South African number passes, not mobiles only. */
function shopPhone(raw: string): string | null {
  const digits = raw.replace(/[\s()-]/g, "").replace(/^(\+?27|0)/, "");
  return /^[1-8]\d{8}$/.test(digits) ? `+27${digits}` : null;
}

/** What adding a store and correcting one both ask for. */
function shared(input: Record<string, unknown>, errors: Record<string, string>) {
  const description = text(input.description);
  if (description.length > 200) errors.description = "At most 200 characters";
  const address = text(input.address);
  if (address.length < 5 || address.length > 200) errors.address = "Shop number and street address, 5 to 200 characters";
  const minimumOrder = text(input.minimumOrder) || "0";
  if (!RANDS.test(minimumOrder)) errors.minimumOrder = "In rands, such as 50, or leave empty";
  const open = text(input.openTime);
  const close = text(input.closeTime);
  if (open || close) {
    if (!TIME.test(open)) errors.openTime = "A time such as 08:00";
    if (!TIME.test(close)) errors.closeTime = "A time such as 18:00";
  }
  return { description: description || null, address, minimumOrder, hours: open ? { open, close } : null };
}

function validFee(raw: string): boolean {
  return RANDS.test(raw) && Number(raw) <= 500;
}

export function parseStoreForm(input: Record<string, unknown>): FormResult<RegisterStoreInput> {
  const errors: Record<string, string> = {};

  const ownerName = text(input.ownerName);
  if (ownerName.length < 2 || ownerName.length > 80) errors.ownerName = "The owner's name, 2 to 80 characters";
  const ownerPhone = normaliseSaMobile(text(input.ownerPhone));
  if (!ownerPhone) errors.ownerPhone = "A South African mobile number, such as 082 123 4567";

  const name = text(input.name);
  if (name.length < 2 || name.length > 80) errors.name = "The store's name, 2 to 80 characters";
  const kindRaw = text(input.kind);
  const kind = storeKind(kindRaw);
  if (!kind && kindRaw !== OTHER_KIND) errors.kind = "Choose what kind of store it is";
  const phoneRaw = text(input.phone);
  const phone = phoneRaw ? shopPhone(phoneRaw) : null;
  if (phoneRaw && !phone) errors.phone = "A South African number, or leave empty";
  const common = shared(input, errors);

  const complexRaw = text(input.complexId);
  const standAlone = complexRaw === STAND_ALONE;
  if (!standAlone && !ID.test(complexRaw)) errors.complexId = "Choose the complex, or a shop on its own";

  const latRaw = text(input.lat);
  const lngRaw = text(input.lng);
  let position: RegisterStoreInput["position"] = null;
  if (latRaw || lngRaw || standAlone) {
    const lat = degrees(latRaw, SA_BOUNDS.minLat, SA_BOUNDS.maxLat);
    const lng = degrees(lngRaw, SA_BOUNDS.minLng, SA_BOUNDS.maxLng);
    if (lat === null) errors.lat = "Latitude in South Africa is between -35 and -22 (it is negative)";
    if (lng === null) errors.lng = "Longitude in South Africa is between 16 and 33";
    if (lat !== null && lng !== null) position = { lat, lng };
  }

  // Rands as a string, so they reach the decimal column without a float.
  const feeRaw = text(input.deliveryFee);
  if (standAlone && !validFee(feeRaw)) errors.deliveryFee = "In rands, 0 to 500, such as 20";

  if (Object.keys(errors).length) return { ok: false, errors };
  return {
    ok: true,
    value: {
      owner: { name: ownerName, phone: ownerPhone!, sameOwner: input.sameOwner === "on" },
      name,
      kind,
      ...common,
      phone,
      complexId: standAlone ? null : complexRaw,
      position,
      deliveryFee: standAlone ? feeRaw : null,
    },
  };
}

/**
 * Correcting a store. Its place is one field, "-24.6, 29.9", because that is how
 * a map copies it: two fields were where a number was mistyped or swapped.
 */
export function parseStoreEditForm(input: Record<string, unknown>): FormResult<StoreDetails & { storeId: string }> {
  const errors: Record<string, string> = {};
  const storeId = text(input.storeId);
  if (!ID.test(storeId)) errors.storeId = "Store not found";
  const common = shared(input, errors);
  const [latRaw, lngRaw, ...rest] = text(input.position).split(/[\s,;]+/).filter(Boolean);
  const lat = degrees(latRaw ?? "", SA_BOUNDS.minLat, SA_BOUNDS.maxLat);
  const lng = degrees(lngRaw ?? "", SA_BOUNDS.minLng, SA_BOUNDS.maxLng);
  if (lat === null || lng === null || rest.length) errors.position = "Two numbers in South Africa, such as -24.6, 29.9";
  // Sent by the admin's form alone; `editStore` refuses it from anybody else.
  const deliveryFee = text(input.deliveryFee) || null;
  if (input.deliveryFee !== undefined && !validFee(deliveryFee ?? "")) errors.deliveryFee = "In rands, 0 to 500, such as 20";
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, value: { storeId, ...common, position: { lat: lat!, lng: lng! }, deliveryFee } };
}

export function parseStoreKindForm(input: Record<string, unknown>): FormResult<{ storeId: string; kind: StoreKind }> {
  const errors: Record<string, string> = {};
  const storeId = text(input.storeId);
  if (!ID.test(storeId)) errors.storeId = "Choose the store";
  const kind = storeKind(text(input.kind));
  if (!kind) errors.kind = "Choose what kind of store it is";
  return kind && !errors.storeId ? { ok: true, value: { storeId, kind } } : { ok: false, errors };
}

export function parseStoreApprovalForm(input: Record<string, unknown>): FormResult<{ storeId: string; approved: boolean }> {
  const storeId = text(input.storeId);
  const to = text(input.to);
  if (!ID.test(storeId) || (to !== "show" && to !== "hide")) return { ok: false, errors: { storeId: "Store not found" } };
  return { ok: true, value: { storeId, approved: to === "show" } };
}
