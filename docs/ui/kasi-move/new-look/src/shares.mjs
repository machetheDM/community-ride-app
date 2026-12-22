// Measures how much of a screen each palette colour covers: every pixel goes to its nearest colour.
//   node shares.mjs old-home.png welcome.png home.png store.png details.png   writes shares.json
import { createRequire } from "node:module"; import { writeFileSync } from "node:fs"; import { P } from "./palette.mjs";
const sharp = createRequire(import.meta.url)("sharp");
const GROUP = { deep: "deep", brand: "brand", brandStrong: "brand", brandSoft: "canvas", live: "live", spark: "spark", ink: "ink", ink2: "ink", muted: "ink", surface: "canvas", canvas: "canvas", photo: "canvas" };
const near = Object.entries({ ...P, photo: "#E9E7E0" }).map(([k, h]) => [GROUP[k], ...[1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))]);
async function share(f) { const { data, info } = await sharp(f).removeAlpha().raw().toBuffer({ resolveWithObject: true }); const n = {}; const t = info.width * info.height; for (let i = 0; i < data.length; i += 3) { let b = 1e9, g; for (const [k, r, gr, bl] of near) { const d = (data[i] - r) ** 2 + (data[i + 1] - gr) ** 2 + (data[i + 2] - bl) ** 2; if (d < b) { b = d; g = k; } } n[g] = (n[g] || 0) + 1; } return Object.fromEntries(["canvas", "deep", "brand", "ink", "live", "spark"].map((k) => [k, +((n[k] || 0) / t).toFixed(4)])); }
const [, , oldHome, ...now] = process.argv; const all = await Promise.all([oldHome, ...now].map(share)); const rest = all.slice(1);
const out = { oldHome: all[0], newHome: all[2], new: Object.fromEntries(Object.keys(all[0]).map((k) => [k, +(rest.reduce((s, x) => s + x[k], 0) / rest.length).toFixed(4)])) };
writeFileSync(new URL("./shares.json", import.meta.url), JSON.stringify(out, null, 1) + "\n"); console.log(out);
