import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "@jest/globals";
import { businessKind, type KindOfStore } from "../../../../merchant-portal/src/lib/business-kind";

/** Which picture a merchant's overview and orders page wear (apps/merchant-portal/src/lib/business-kind.ts). */
const store = (...names: string[]): KindOfStore => ({ isPharmacy: false, categories: names.map((name) => ({ name })) });
const pharmacy: KindOfStore = { isPharmacy: true, categories: [] };

describe("businessKind", () => {
  it.each(["food", "grocery", "pharmacy", "fashion", "hardware"])("reads %s from a category, whatever its capitals or the words around it", (kind) => {
    expect(businessKind([store(kind)])).toBe(kind);
    expect(businessKind([store("Specials", `Fresh ${kind.toUpperCase()} & more`)])).toBe(kind);
  });
  it("takes the partner pharmacy's mark over its categories", () => {
    expect(businessKind([pharmacy])).toBe("pharmacy");
    expect(businessKind([{ isPharmacy: true, categories: [{ name: "Food" }] }])).toBe("pharmacy");
  });
  it("is one kind when every store is that kind", () => {
    expect(businessKind([store("Food"), store("Fast food", "Drinks")])).toBe("food");
    expect(businessKind([pharmacy, store("Pharmacy")])).toBe("pharmacy");
  });
  it("is mixed for two kinds, in two stores or in one", () => {
    expect(businessKind([store("Food"), store("Grocery")])).toBe("mixed");
    expect(businessKind([store("Food", "Grocery")])).toBe("mixed");
  });
  it("is mixed when a store has no category we know, and when there is no store yet", () => {
    expect(businessKind([])).toBe("mixed");
    expect(businessKind([store()])).toBe("mixed");
    expect(businessKind([store("Airtime")])).toBe("mixed");
    expect(businessKind([store("Food"), store("Airtime")])).toBe("mixed");
  });
  it("knows every category the customer app's home tiles open", () => {
    const home = readFileSync(join(__dirname, "../../../../customer-app/app/(tabs)/index.tsx"), "utf8");
    const tiles = [...home.matchAll(/category: "([^"]+)"/g)].map((m) => m[1]!);
    expect(tiles.length).toBeGreaterThan(0);
    for (const tile of tiles) expect(businessKind([store(tile)])).toBe(tile.toLowerCase());
  });
});
