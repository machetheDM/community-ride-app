// Writes the approved logo, "The K route" (the owner's choice, 22 December 2026), as the app's icon
// sources: marketing/brand/kasi-move/customer/*.svg, and the driver app's (driver/*.svg, the owner's
// choice, 28 December 2026): the same K on the live green, its route starting at a steering wheel.
// driver/mark.svg is the pamphlets' mark, which the Play banners still use, and is not written here. Then `node scripts/make-app-icons.mjs` renders
// the PNGs. Run from the repository root: node docs/ui/kasi-move/new-look/src/app-icons.mjs
import { writeFileSync } from "node:fs";
import { A, layers, wordmark } from "./logos.mjs";
import { P } from "./palette.mjs";
const out = (name, note, body, app = "customer") => writeFileSync(new URL(`../../../../../marketing/brand/kasi-move/${app}/${name}.svg`, import.meta.url),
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
out("splash", "What the phone shows before the app starts: the whole K, without the location rings, which Android's round mask would cut. The app moves on from here (components/brand/Splash.tsx).", art.replace(strip(l.rings), ""));
out("favicon", "The icon with round corners, for a browser tab.", `<defs>${strip(A.defs)}<clipPath id="r"><rect width="1024" height="1024" rx="230"/></clipPath></defs><g clip-path="url(#r)">${strip(A.tileArt)}${art}</g>`);
// The driver's: the street deep, the ground and the route live green, and where the customer's route
// starts at a stop, this one starts at a wheel. The head of the pin stays white.
const START = [744, 816], LIVE = "#3FD18F", DEEP = "#06281D";
const wheel = (hub) => `<g fill="none" stroke="${DEEP}" stroke-width="34"><circle cx="${START[0]}" cy="${START[1]}" r="104"/><path d="M${START[0] - 100} ${START[1]}H${START[0] + 100}M${START[0]} ${START[1]}V${START[1] + 100}"/></g><circle cx="${START[0]}" cy="${START[1]}" r="40" fill="${DEEP}"/><circle cx="${START[0]}" cy="${START[1]}" r="17" fill="${hub}"/>`;
const noStart = A.art().replace(/<circle class="ring"[^>]*\/>/g, "").replace(/<circle cx="744" cy="816"[^>]*\/>/g, "");
const swapped = noStart.replace(/#3FD18F/gi, "@L").replace(/#06281D/gi, LIVE).replace(/@L/g, DEEP).replace(/#08573D/gi, LIVE)
  .replace(/(<circle cx="680" cy="288" r="110" fill=")#3FD18F/, "$1#fff").replace(/(<path d="[^"]*" fill=")#fff(" stroke=")#fff(" stroke-width="10")/, `$1${DEEP}$2${DEEP}$3`);
const drive = strip(swapped) + `<circle cx="${START[0]}" cy="${START[1]}" r="138" fill="${LIVE}"/>${wheel(LIVE)}`;
const ground = `<rect width="1024" height="1024" fill="${LIVE}"/>`;
// One colour for Android's themed icon: a clear ring around the wheel instead of the ground's own.
const monoWheel = `<defs><mask id="w"><rect width="1024" height="1024" fill="#fff"/><circle cx="${START[0]}" cy="${START[1]}" r="138" fill="#000"/></mask></defs><g mask="url(#w)">${strip(A.mono("#fff"))}</g>${wheel("#000").replaceAll(DEEP, "#fff").replace(/<circle[^>]*r="40"[^>]*\/><circle[^>]*r="17"[^>]*\/>/, `<circle cx="${START[0]}" cy="${START[1]}" r="28" fill="none" stroke="#fff" stroke-width="24"/>`)}`;
out("icon", "The K route on live green, starting at a steering wheel.", defs + ground + drive, "driver");
out("adaptive-background", "The ground alone: Android moves it behind the drawing.", ground, "driver");
out("adaptive-foreground", "The K and its wheel, inside Android's 66 dp safe circle.", defs + fit(drive), "driver");
out("adaptive-monochrome", "Android 13 themed icon: one colour, which the launcher tints.", fit(monoWheel), "driver");
out("favicon", "The icon with round corners, for a browser tab.", `<defs>${strip(A.defs)}<clipPath id="r"><rect width="1024" height="1024" rx="230"/></clipPath></defs><g clip-path="url(#r)">${ground}${drive}</g>`, "driver");
// The name as outlines, for components/brand/Wordmark.tsx: no font has to load before the splash.
const w = wordmark({ style: "a", ink: "INK", accent: "ACCENT" }), [letters, dot] = [...w.svg.matchAll(/ d="([^"]+)"/g)].map((m) => m[1].replace(/\d+\.\d{2,}/g, (n) => String(+(+n).toFixed(1))));
for (const app of ["customer-app", "driver-app"]) writeFileSync(new URL(`../../../../../apps/${app}/components/brand/wordmark-path.ts`, import.meta.url),
  `/** "Kasi Move" as outlines (Geist ExtraBold, SIL Open Font License), the dot of the i as the logo's pin. Written by docs/ui/kasi-move/new-look/src/app-icons.mjs. */\nexport const WORD_BOX = { x: 40, y: -860, width: ${Math.round(w.w - 60)}, height: 880 } as const;\nexport const WORD_LETTERS = "${letters}";\nexport const WORD_DOT = "${dot}";\n`);
