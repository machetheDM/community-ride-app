/**
 * The product's name and the area it serves, as the screens show them (the owner's
 * decision, 19 December 2026: "Kasi Move · Leeuwfontein & surrounds", a Businesses
 * BlackBox solution).
 *
 * Both apps keep an identical copy of this file and `scripts/check-app-look.mjs` fails
 * the build when they differ, so the next township is a change to AREA here and in the
 * other app's copy, nothing else. The names under the launcher icon live in each app's
 * app.json. Code identifiers, the `@ride/*` packages, the database and the API keep
 * their old names on purpose.
 */
export const BRAND = "Kasi Move";
export const DRIVER_APP_NAME = "Kasi Move Driver";
export const AREA = "Leeuwfontein & surrounds";

/** "Kasi Move · Leeuwfontein & surrounds": the line a screen shows where it names a place. */
export const BRAND_WITH_AREA = `${BRAND} · ${AREA}`;

/**
 * The shopping-complex shopper's name (backlog R9, ADR 0017): the owner's decision of
 * 20 December 2026. Change it here and in the other app's copy, nothing else.
 */
export const SHOPPER_SERVICE = "Errand Agent";
/** The partner-pharmacy delivery (backlog R10). */
export const PHARMACY_SERVICE = "Pharmacy delivery";
