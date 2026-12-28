import { describe, it, expect } from "@jest/globals";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { STORE_KINDS, storeKinds } from "@ride/db/stores";
import { STAND_ALONE, parseStoreApprovalForm, parseStoreEditForm, parseStoreForm, parseStoreKindForm } from "../../../../merchant-portal/src/lib/store-form";

/**
 * The admin's "add a store" form, tested from the API suite because the portal
 * has no test runner. It posts to a public Server Action.
 */

const inComplex = {
  ownerName: "Test Owner",
  ownerPhone: "060 000 1234",
  name: "Test Spaza",
  kind: "Food",
  phone: "",
  description: "",
  complexId: "complex_1",
  address: "Shop 4, 1 Main Road, Testville",
  lat: "",
  lng: "",
  deliveryFee: "",
  minimumOrder: "",
  openTime: "",
  closeTime: "",
};
const alone = { ...inComplex, complexId: STAND_ALONE, lat: "-24.6", lng: "29.9", deliveryFee: "18.50" };

function errorsOf(input: Record<string, unknown>): string[] {
  const result = parseStoreForm(input);
  return result.ok ? [] : Object.keys(result.errors).sort();
}

describe("parseStoreForm", () => {
  it("takes a store in a complex with the optional fields empty", () => {
    expect(parseStoreForm(inComplex)).toEqual({
      ok: true,
      value: {
        owner: { name: "Test Owner", phone: "+27600001234", sameOwner: false },
        name: "Test Spaza",
        kind: "Food",
        description: null,
        phone: null,
        address: "Shop 4, 1 Main Road, Testville",
        complexId: "complex_1",
        position: null,
        deliveryFee: null,
        minimumOrder: "0",
        hours: null,
      },
    });
  });

  it("needs a position and a fee for a shop on its own", () => {
    expect(errorsOf({ ...alone, lat: "", lng: "", deliveryFee: "" })).toEqual(["deliveryFee", "lat", "lng"]);
    const result = parseStoreForm(alone);
    expect(result.ok && result.value).toMatchObject({ complexId: null, position: { lat: -24.6, lng: 29.9 }, deliveryFee: "18.50" });
  });

  it("refuses half a position, a flipped latitude and a place outside South Africa", () => {
    expect(errorsOf({ ...inComplex, lat: "-24.6" })).toEqual(["lng"]);
    expect(errorsOf({ ...alone, lat: "24.6" })).toEqual(["lat"]);
    expect(errorsOf({ ...alone, lng: "45" })).toEqual(["lng"]);
  });

  it("takes a landline for the shop, but a mobile for the owner who gets the codes", () => {
    const result = parseStoreForm({ ...inComplex, phone: "012 345 6789" });
    expect(result.ok && result.value.phone).toBe("+27123456789");
    expect(errorsOf({ ...inComplex, ownerPhone: "012 345 6789" })).toEqual(["ownerPhone"]);
    expect(errorsOf({ ...inComplex, phone: "12345" })).toEqual(["phone"]);
  });

  it("wants both hours or neither, and real times", () => {
    expect(errorsOf({ ...inComplex, openTime: "08:00" })).toEqual(["closeTime"]);
    expect(errorsOf({ ...inComplex, openTime: "25:00", closeTime: "18:00" })).toEqual(["openTime"]);
    const result = parseStoreForm({ ...inComplex, openTime: "08:00", closeTime: "18:00" });
    expect(result.ok && result.value.hours).toEqual({ open: "08:00", close: "18:00" });
  });

  it("refuses amounts that are not rands, and a form with nothing in it", () => {
    for (const minimumOrder of ["-5", "1e2", "abc", "10.555"]) expect(errorsOf({ ...inComplex, minimumOrder })).toEqual(["minimumOrder"]);
    expect(errorsOf({})).toEqual(["address", "complexId", "kind", "name", "ownerName", "ownerPhone"]);
  });

  it("reads the second-shop box only when it is ticked", () => {
    const ticked = parseStoreForm({ ...inComplex, sameOwner: "on" });
    expect(ticked.ok && ticked.value.owner.sameOwner).toBe(true);
    const other = parseStoreForm({ ...inComplex, sameOwner: "true" });
    expect(other.ok && other.value.owner.sameOwner).toBe(false);
  });
});

describe("a store's kind", () => {
  it("offers exactly the tiles the customer app has", () => {
    const screen = readFileSync(join(__dirname, "../../../../customer-app/app/(tabs)/stores.tsx"), "utf8");
    const tiles = JSON.parse(/const CATEGORIES = (\[[^\]]*\])/.exec(screen)![1]) as string[];
    expect(tiles).toEqual(["All", ...STORE_KINDS]);
  });

  it("takes a tile, or Other for none, and nothing else", () => {
    const other = parseStoreForm({ ...inComplex, kind: "Other" });
    expect(other.ok && other.value.kind).toBeNull();
    for (const kind of ["", "food", "Toys"]) expect(errorsOf({ ...inComplex, kind })).toEqual(["kind"]);
    expect(parseStoreKindForm({ storeId: "s1", kind: "Grocery" })).toEqual({ ok: true, value: { storeId: "s1", kind: "Grocery" } });
    // Changing a store to "Other" would hide it from its tile by accident.
    expect(parseStoreKindForm({ storeId: "s1", kind: "Other" }).ok).toBe(false);
    expect(parseStoreKindForm({ storeId: "", kind: "Food" }).ok).toBe(false);
  });

  it("reads the tiles from the shelves as the API does: any shelf with the word in it", () => {
    expect(storeKinds([{ name: "Fast food" }, { name: "Drinks" }])).toEqual(["Food"]);
    expect(storeKinds([{ name: "Drinks" }])).toEqual([]);
  });
});

describe("parseStoreApprovalForm", () => {
  it("accepts show or hide for an id, and nothing else", () => {
    expect(parseStoreApprovalForm({ storeId: "s1", to: "show" })).toEqual({ ok: true, value: { storeId: "s1", approved: true } });
    expect(parseStoreApprovalForm({ storeId: "s1", to: "hide" })).toEqual({ ok: true, value: { storeId: "s1", approved: false } });
    expect(parseStoreApprovalForm({ storeId: "s1", to: "true" }).ok).toBe(false);
    expect(parseStoreApprovalForm({ storeId: "a b", to: "show" }).ok).toBe(false);
  });
});

describe("parseStoreEditForm", () => {
  const edit = { storeId: "store_1", address: "Shop 4, 1 Main Road", position: "-24.6, 29.9", openTime: "", closeTime: "", minimumOrder: "", description: "" };
  const errors = (over: Record<string, unknown>) => {
    const result = parseStoreEditForm({ ...edit, ...over });
    return result.ok ? [] : Object.keys(result.errors);
  };

  it("reads a place as a map copies it, with or without the space", () => {
    for (const position of ["-24.6, 29.9", "-24.6,29.9", " -24.6  29.9 "]) {
      expect(parseStoreEditForm({ ...edit, position })).toEqual({
        ok: true,
        value: { storeId: "store_1", address: edit.address, position: { lat: -24.6, lng: 29.9 }, minimumOrder: "0", hours: null, description: null, deliveryFee: null },
      });
    }
  });

  it("refuses a place that is swapped, half given, abroad or not numbers", () => {
    for (const position of ["29.9, -24.6", "-24.6", "", "24.6, 29.9", "-24.6, 29.9, 3", "24°36'S 29°54'E"]) expect(errors({ position })).toEqual(["position"]);
  });

  it("asks for a fee only when the form had one", () => {
    expect(errors({ deliveryFee: "" })).toEqual(["deliveryFee"]);
    expect(errors({ deliveryFee: "501" })).toEqual(["deliveryFee"]);
    const result = parseStoreEditForm({ ...edit, deliveryFee: "18.50" });
    expect(result.ok && result.value.deliveryFee).toBe("18.50");
  });
});
