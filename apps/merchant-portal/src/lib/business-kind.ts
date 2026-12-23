import { storeKinds, type StoreKind } from "@ride/db/stores";

/** What a merchant sells, for the picture on the overview and the orders page. */
export type BusinessKind = Lowercase<StoreKind> | "mixed";

export interface KindOfStore {
  isPharmacy: boolean;
  categories: { name: string }[];
}

/** What `businessKind` reads of a store. */
export const kindSelect = { isPharmacy: true, categories: { select: { name: true } } } as const;

/** The customer app's tiles (`storeKinds`), so a store is never one kind to its customers and another to its owner. */
const kindsOf = ({ isPharmacy, categories }: KindOfStore): readonly BusinessKind[] =>
  isPharmacy ? ["pharmacy"] : storeKinds(categories).map((kind) => kind.toLowerCase() as Lowercase<StoreKind>);

/** The one kind every store is. "mixed" for two kinds, for a store of no kind we know, and for no store yet. */
export function businessKind(stores: KindOfStore[]): BusinessKind {
  const each = stores.map(kindsOf);
  const kinds = new Set(each.flat());
  return kinds.size === 1 && each.every((k) => k.length === 1) ? [...kinds][0]! : "mixed";
}
