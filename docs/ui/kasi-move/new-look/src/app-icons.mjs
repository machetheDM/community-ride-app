// Writes the approved logo, "The K route" (the owner's choice, 22 December 2026), as the app's icon
// sources: marketing/brand/kasi-move/customer/*.svg. Then `node scripts/make-app-icons.mjs` renders
// the PNGs. Run from the repository root: node docs/ui/kasi-move/new-look/src/app-icons.mjs
import { writeFileSync } from "node:fs";
import { A, layers, wordmark } from "./logos.mjs";
import { P } from "./palette.mjs";
const out = (name, note, body) => writeFileSync(new URL(`../../../../../marketing/brand/kasi-move/customer/${name}.svg`, import.meta.url),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024"><!-- ${note} Written by docs/ui/kasi-move/new-look/src/app-icons.mjs. -->${body}</svg>\n`);
const strip = (s) => s.replace(/ class="[^"]*"/g, "").replace(/ pathLength="1"/g, "").replace(/\n/g, "");
const defs = `<defs>${strip(A.defs)}</defs>`, art = strip(A.art()), l = layers();
// Android shows 72 of an adaptive layer's 108 dp and promises only the middle 66 dp circle, so the
// drawing (whose farthest point is 431 of 512 from the centre) is scaled into it: 512 * 66/108 / 431.
const k = 0.72, fit = (s) => `<g transform="translate(512 512) scale(${k}) translate(-512 -512)">${s}</g>`;
out("icon", "The K route: a K made of a street and a live route that ends at a home.", defs + strip(A.tileArt) + art);
out("adaptive-background", "The ground alone: Android moves it behind the drawing.", defs + `<g transform="translate(512 512) scale(${k}) translate(-512 -512)">${strip(A.tileArt).replace(/<rect width="1024" height="1024"/g, '<rect x="-256" y="-256" width="1536" height="1536"').replace(/M288 -40V1064M-40 520H1064/, "M288 -256V1280M-256 520H1280").replace("L1064 -96", "L1224 -256").replace("L992 1064", "L1208 1280").replace("L-40 1008", "L-256 1224").replace("L-40 32", "L-256 -184").replace("M872 -40V1064", "M872 -256V1280")}</g>`);
out("adaptive-foreground", "The K alone, inside Android's 66 dp safe circle.", fit(art));
out("adaptive-monochrome", "Android 13 themed icon: one colour, which the launcher tints.", fit(strip(A.mono("#fff"))));
out("mark", "The K alone, for places that draw their own ground.", art);
out("splash", "What the phone shows before the app starts: the street and the first stop. The app draws the route on from here (components/brand/Splash.tsx).", strip(l.road) + `<circle cx="${l.from[0]}" cy="${l.from[1]}" r="56" fill="${P.live}"/>` + strip(l.start));
out("favicon", "The icon with round corners, for a browser tab.", `<defs>${strip(A.defs)}<clipPath id="r"><rect width="1024" height="1024" rx="230"/></clipPath></defs><g clip-path="url(#r)">${strip(A.tileArt)}${art}</g>`);
// The name as outlines, for components/brand/Wordmark.tsx: no font has to load before the splash.
const w = wordmark({ style: "a", ink: "INK", accent: "ACCENT" }), [letters, dot] = [...w.svg.matchAll(/ d="([^"]+)"/g)].map((m) => m[1].replace(/\d+\.\d{2,}/g, (n) => String(+(+n).toFixed(1))));
writeFileSync(new URL("../../../../../apps/customer-app/components/brand/wordmark-path.ts", import.meta.url),
  `/** "Kasi Move" as outlines (Geist ExtraBold, SIL Open Font License), the dot of the i as the logo's pin. Written by docs/ui/kasi-move/new-look/src/app-icons.mjs. */\nexport const WORD_BOX = { x: 40, y: -860, width: ${Math.round(w.w - 60)}, height: 880 } as const;\nexport const WORD_LETTERS = "${letters}";\nexport const WORD_DOT = "${dot}";\n`);
