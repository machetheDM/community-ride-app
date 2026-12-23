/**
 * The customer app's home tiles find a store by these words, anywhere in a category's name and
 * whatever its capitals (`apps/api/src/app/api/stores/route.ts`), so a store is never one kind to its
 * customers and another to its owner.
 */
const WORDS = ["food", "grocery", "pharmacy", "fashion", "hardware"] as const;

/** What a merchant sells, for the picture on the overview and the orders page. */
export type BusinessKind = (typeof WORDS)[number] | "mixed";

export interface KindOfStore {
  isPharmacy: boolean;
  categories: { name: string }[];
}

/** What `businessKind` reads of a store. */
export const kindSelect = { isPharmacy: true, categories: { select: { name: true } } } as const;

const kindsOf = ({ isPharmacy, categories }: KindOfStore): readonly BusinessKind[] =>
  isPharmacy ? ["pharmacy"] : WORDS.filter((word) => categories.some((c) => c.name.toLowerCase().includes(word)));

/** The one kind every store is. "mixed" for two kinds, for a store of no kind we know, and for no store yet. */
export function businessKind(stores: KindOfStore[]): BusinessKind {
  const each = stores.map(kindsOf);
  const kinds = new Set(each.flat());
  return kinds.size === 1 && each.every((k) => k.length === 1) ? [...kinds][0]! : "mixed";
}
