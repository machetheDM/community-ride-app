/**
 * Stands in for expo-secure-store when an app runs in a desktop browser (`npx expo start --web`).
 *
 * The browser preview exists so the apps can be tried and screenshotted on a laptop with
 * no phone (docs/demo-guide.md). expo-secure-store has no web implementation, so without
 * this the apps cannot keep a sign-in there. Tokens go in sessionStorage: they live for one
 * tab and are gone when it closes. A browser offers nothing like the phone's Keystore, so
 * this never runs in a production bundle; the apps ship to phones only.
 *
 * Metro swaps it in for web only (apps/*\/metro.config.js).
 */
if (process.env.NODE_ENV === "production") {
  throw new Error("The web preview is for development only; the apps ship to phones.");
}

const store = typeof sessionStorage !== "undefined" ? sessionStorage : null;

export async function getItemAsync(key) {
  return store ? store.getItem(key) : null;
}

export async function setItemAsync(key, value) {
  if (store) store.setItem(key, value);
}

export async function deleteItemAsync(key) {
  if (store) store.removeItem(key);
}

export function isAvailableAsync() {
  return Promise.resolve(Boolean(store));
}
