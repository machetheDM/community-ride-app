import { describe, it, expect } from "@jest/globals";
import { parseOnSaleForm, parseProductEditForm, parseProductForm } from "../../../../merchant-portal/src/lib/product-form";

/** A store's product forms (threat model OC-10), tested here because the portal has no test runner. */

const typed = { storeId: "store_1", name: "Kota with chips", price: "35", description: "", stock: "" };

function errorsOf(input: Record<string, unknown>): string[] {
  const result = parseProductForm(input);
  return result.ok ? [] : Object.keys(result.errors).sort();
}

describe("parseProductForm", () => {
  it("takes a name and a price, with the rest empty", () => {
    expect(parseProductForm(typed)).toEqual({
      ok: true,
      value: { storeId: "store_1", name: "Kota with chips", price: "35.00", description: null, stock: null },
    });
  });

  it.each([
    ["25.5", "25.50"],
    ["R25", "25.00"],
    ["R 25,50", "25.50"],
    ["0.50", "0.50"],
  ])("reads the price %s", (price, expected) => {
    expect(parseProductForm({ ...typed, price })).toMatchObject({ ok: true, value: { price: expected } });
  });

  it.each(["", "0", "0.00", "-5", "abc", "1e3", "25.505", "1 000", "100000", "Infinity"])("refuses the price %p", (price) => {
    expect(errorsOf({ ...typed, price })).toEqual(["price"]);
  });

  it("keeps a stock of 0 apart from one that is not counted", () => {
    expect(parseProductForm({ ...typed, stock: "0" })).toMatchObject({ value: { stock: 0 } });
    for (const stock of ["-1", "1.5", "12345", "ten"]) expect(errorsOf({ ...typed, stock })).toEqual(["stock"]);
  });

  it("refuses a missing name, long text, an id that is not one, and values that are not text", () => {
    expect(errorsOf({ ...typed, name: " " })).toEqual(["name"]);
    expect(errorsOf({ ...typed, name: "x".repeat(81), description: "x".repeat(201) })).toEqual(["description", "name"]);
    expect(errorsOf({ ...typed, storeId: "a b" })).toEqual(["storeId"]);
    expect(errorsOf({ storeId: {}, name: [], price: 5 })).toEqual(["name", "price", "storeId"]);
  });
});

describe("the other product forms", () => {
  it("carries the stock the page showed, counted or not", () => {
    const edit = { ...typed, productId: "p_1", stock: "8" };
    expect(parseProductEditForm({ ...edit, stockSeen: "3" })).toMatchObject({ ok: true, value: { productId: "p_1", stock: 8, stockSeen: 3 } });
    expect(parseProductEditForm({ ...edit, stockSeen: "" })).toMatchObject({ ok: true, value: { stockSeen: null } });
    expect(parseProductEditForm({ ...edit, stockSeen: "x" }).ok).toBe(false);
    expect(parseProductEditForm({ ...edit, productId: "" }).ok).toBe(false);
  });

  it("puts on or takes off sale, and nothing else", () => {
    expect(parseOnSaleForm({ productId: "p_1", to: "on" })).toEqual({ ok: true, value: { productId: "p_1", onSale: true } });
    expect(parseOnSaleForm({ productId: "p_1", to: "off" })).toMatchObject({ value: { onSale: false } });
    expect(parseOnSaleForm({ productId: "p_1", to: "delete" }).ok).toBe(false);
  });
});
