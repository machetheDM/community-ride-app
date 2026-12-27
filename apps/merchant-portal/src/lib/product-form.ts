/**
 * Validation for a store's product forms (threat model OC-10). Pure, like
 * store-form.ts: the forms post to public Server Actions, so every field is
 * parsed here rather than trusted from the browser.
 */

import type { ProductFields } from "@ride/db/products";
import type { FormResult } from "./event-forms";

const ID = /^[A-Za-z0-9_-]{1,64}$/;
const RANDS = /^\d{1,5}(\.\d{1,2})?$/;
const COUNT = /^\d{1,4}$/;

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** "R25,50" is how a price is written here, so it is read the same as 25.50. */
function rands(raw: string): string | null {
  const plain = raw.replace(/^R\s*/i, "").replace(",", ".");
  return RANDS.test(plain) && Number(plain) > 0 ? Number(plain).toFixed(2) : null;
}

function fields(input: Record<string, unknown>, errors: Record<string, string>): ProductFields {
  const name = text(input.name);
  if (name.length < 2 || name.length > 80) errors.name = "The product's name, 2 to 80 characters";
  const description = text(input.description);
  if (description.length > 200) errors.description = "At most 200 characters";
  const price = rands(text(input.price));
  if (!price) errors.price = "In rands, more than 0, such as 25 or 25.50";
  const stock = text(input.stock);
  if (stock && !COUNT.test(stock)) errors.stock = "A whole number, or leave empty";
  return { name, description: description || null, price: price ?? "", stock: stock ? Number(stock) : null };
}

export function parseProductForm(input: Record<string, unknown>): FormResult<ProductFields & { storeId: string }> {
  const errors: Record<string, string> = {};
  const storeId = text(input.storeId);
  if (!ID.test(storeId)) errors.storeId = "Store not found";
  const value = { ...fields(input, errors), storeId };
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, value };
}

export function parseProductEditForm(
  input: Record<string, unknown>
): FormResult<ProductFields & { productId: string; stockSeen: number | null }> {
  const errors: Record<string, string> = {};
  const productId = text(input.productId);
  const seen = text(input.stockSeen);
  if (!ID.test(productId) || (seen && !COUNT.test(seen))) errors.productId = "Product not found";
  const value = { ...fields(input, errors), productId, stockSeen: seen ? Number(seen) : null };
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, value };
}

export function parseOnSaleForm(input: Record<string, unknown>): FormResult<{ productId: string; onSale: boolean }> {
  const productId = text(input.productId);
  const to = text(input.to);
  if (!ID.test(productId) || (to !== "on" && to !== "off")) return { ok: false, errors: { productId: "Product not found" } };
  return { ok: true, value: { productId, onSale: to === "on" } };
}
