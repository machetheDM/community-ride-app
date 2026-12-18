import { photoStoreFromEnv, type PhotoStore } from "@ride/db/photo-store";

/**
 * The API's photo store, made once per instance from the environment
 * (`@ride/db/photo-store`). Null when photos are off: then no photo is served.
 * Tests swap it with `setPhotoStoreForTests`.
 */
let store: PhotoStore | null | undefined;

export function photoStore(): PhotoStore | null {
  if (store === undefined) store = photoStoreFromEnv();
  return store;
}

export function setPhotoStoreForTests(next: PhotoStore | null | undefined): void {
  store = next;
}
