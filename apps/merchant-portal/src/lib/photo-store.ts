import "server-only";
import { photoStoreFromEnv, type PhotoStore } from "@ride/db/photo-store";

/**
 * The portal's photo store, made once per instance (`@ride/db/photo-store`). Null when
 * photos are off in production (no PHOTO_STORE set): uploads then say so.
 */
let store: PhotoStore | null | undefined;

export function photoStore(): PhotoStore | null {
  if (store === undefined) store = photoStoreFromEnv();
  return store;
}
