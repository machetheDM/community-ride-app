import type { ViewInstance } from "react-native";
import type { ImperativeRouter } from "expo-router";
import type { ProductPhotoRef } from "@/components/ProductPhotos";
import { placeOf, type Place } from "@/components/ui";

/** What the card already knows, so the page has a name, a price and a picture in its first frame. */
export interface ProductPreview {
  id: string;
  name: string;
  price: string | number;
  photos: ProductPhotoRef[];
}

let pending: { preview: ProductPreview; from: Place | null } | null = null;

/** Opens a product's page out of the card's own picture (`useTravel`). */
export async function openProduct(router: ImperativeRouter, storeId: string, preview: ProductPreview, picture: ViewInstance | null, via: "store" | "home") {
  const from = await placeOf(picture);
  pending = { preview, from };
  router.push({ pathname: "/product/[id]", params: { id: preview.id, storeId, via } });
}

/** The product page's first frame. Only for the product just pressed: a link or a reload finds nothing here. */
export function pressedProduct(id: string) {
  return pending?.preview.id === id ? pending : null;
}
