// One palette for the logo, the splash and every screen. Everything but `deep` and `spark` is already
// in apps/customer-app/constants/theme.ts under the same name.
export const P = {
  deep: "#06281D", brand: "#0B6B4B", brandStrong: "#08573D", brandSoft: "#E4F1EA", live: "#3FD18F",
  spark: "#F5C400", ink: "#141414", ink2: "#3A3B3C", muted: "#62635F", surface: "#F4F4F1", canvas: "#FFFFFF",
};
/** [token, name, what it does, is it new]. The share each covers is measured into shares.json by shares.mjs. */
export const ROLES = [
  ["canvas", "Warm neutrals", "White and the app’s warm grey (#F4F4F1): pages, cards, fields.", false],
  ["deep", "Deep green", "The ground: app icon, splash, welcome, the top of home, the tab bar.", true],
  ["brand", "Brand green", "Banners, store fronts, links and state. Already the app’s green.", false],
  ["ink", "Ink", "Words, and the one main button on a light page, as today.", false],
  ["live", "Live green", "What is moving or where you are: the route, your tab, your location.", false],
  ["spark", "Yellow spark", "The light in the home, and your basket count. Never a field, a button or words on white.", true],
];
const lum = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
/** WCAG 2.2 contrast ratio. */
export const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
/** Every text and control pair the samples use: [words, ground, where, least allowed]. */
export const PAIRS = [
  ["canvas", "deep", "White words on deep green", 4.5], ["live", "deep", "Live green on deep green", 4.5], ["spark", "deep", "Yellow spark on deep green", 3],
  ["canvas", "brand", "White words on brand green", 4.5], ["ink", "live", "Black icon on live green", 4.5], ["ink", "spark", "Black number on yellow", 4.5],
  ["brand", "surface", "Green links on warm grey", 4.5], ["brand", "brandSoft", "Green icon on pale green", 4.5], ["muted", "surface", "Small grey words on warm grey", 4.5], ["ink", "brandSoft", "Black words on pale green", 4.5],
];
if (process.argv[1]?.endsWith("palette.mjs")) for (const [a, b, n, min] of PAIRS) { const r = ratio(P[a], P[b]); console.log(r >= min ? "ok  " : "FAIL", r.toFixed(2), n); }
