#!/usr/bin/env node
/**
 * Keeps the apps' look in one place (AGENTS.md, Conventions, "The look"). Two checks:
 *
 * 1. The customer app and the operator app keep identical copies of the theme
 *    (constants/theme.ts), the brand and area (constants/brand.ts), the shared
 *    components (components/ui/), the logo, splash, tab bar and pictures' code and the screens for reports, blocks, the terms and the profile photo. Two copies, not a package, because Metro and the Expo
 *    web preview resolve app-local files without any workspace configuration. It fails
 *    when a file differs or exists in one app only.
 * 2. No screen writes its own colour: a hex or rgb() literal anywhere in an app outside
 *    constants/theme.ts fails, so every colour is a named token whose contrast was measured.
 * 3. No gradient anywhere in the apps or the portal (a gradient class, CSS gradient or
 *    LinearGradient), outside comments. One exception, the owner's decisions of 22 December 2026
 *    (customer app) and 23 December 2026 (portal): the soft light on the deep green ground, drawn
 *    once in each app's components/brand/DeepGround.tsx from `deepLight` to `deep`. `deepLight` is
 *    used nowhere else. In the portal the owner then asked for blended cards and panes (23 December
 *    2026): its approved blends are named tokens in globals.css, listed in BLENDS below with the
 *    text that sits on each, which must hold 4.5:1 (3:1 for an icon) at every stop. The shop
 *    awning's shading is the one drawn in SVG. Any other gradient, or an unlisted name, fails.
 * 4. The portal's one dark field is that green ground at the top of a page (the owner's choice A,
 *    23 December 2026; it replaced the black feature panel of 19 December): only the page header and
 *    the sign-in page draw it, and a page has one header at a time.
 * 5. The portal's product name and area (src/lib/brand.ts) are the apps'.
 * 6. Yellow (`spark`) stays a small mark (the owner's decision, 22 December 2026): only the logo's
 *    light and the basket's count use it, and in the portal the count of what waits in the menu, so
 *    it can never become a field, a button or a word.
 * 7. Each generated picture in the customer app (the driver app's are copies of some of them) sits in its named slot (constants/pictures.ts) and
 *    under its weight (docs/ui/kasi-move/new-look/image-prompts.md): a misspelled name would never
 *    show, and a heavy file costs customers data.
 * 8. The portal's logo outlines, heading font and 3D renders are the customer app's own files, but for three
 *    larger renders of its tiles; no other picture may sit beside them.
 * 9. No page is plain grey (the owner's request, 29 December 2026): an app file that lays the page
 *    colour over a whole page lays the faded township on it too (components/brand/PageGround.tsx),
 *    and words that may pass over the township hold 4.5:1 on each of its tones.
 *
 *   node scripts/check-app-look.mjs
 */
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = join(import.meta.dirname, "..");
const apps = ["apps/customer-app", "apps/driver-app"];
const shared = [
  "constants/theme.ts", "constants/brand.ts", "components/ui",
  // Reporting, blocking and the terms (ADR 0021): one behaviour, so one wording, in both apps.
  // The new look's own pieces (the owner's choice for the driver app, 28 December 2026).
  ...["Awning.tsx", "DeepGround.tsx", "KMark.tsx", "NameTag.tsx", "PageGround.tsx", "scenes.ts", "Splash.tsx", "Wordmark.tsx", "k-route.ts", "wordmark-path.ts"].map((f) => `components/brand/${f}`),
  "components/Picture.tsx", "components/TabBar.tsx", "constants/fonts.ts", "constants/pictures.ts", "context/SplashContext.tsx", "context/ServicesContext.tsx", "hooks/useStatusBar.ts",
  "components/ProfilePhoto.tsx", "lib/profile-photo.ts",
  "components/TermsGate.tsx", "components/PersonActions.tsx", "lib/reports.ts", "app/report.tsx", "app/blocked.tsx",
];

function files(dir) {
  if (!existsSync(dir)) return [];
  if (statSync(dir).isFile()) return [dir];
  return readdirSync(dir).flatMap((name) => files(join(dir, name)));
}

/** Line endings are not a difference: a checkout from before .gitattributes may hold CRLF. */
const read = (p) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");

const problems = [];
for (const item of shared) {
  const [a, b] = apps.map((app) => join(root, app, item));
  const names = new Set([...files(a), ...files(b)].map((p) => relative(p.startsWith(a) ? a : b, p)));
  for (const name of names) {
    const pa = name ? join(a, name) : a;
    const pb = name ? join(b, name) : b;
    const label = join(item, name).replace(/\\/g, "/");
    if (!existsSync(pa) || !existsSync(pb)) problems.push(`${label}: only in ${existsSync(pa) ? apps[0] : apps[1]}`);
    else if (read(pa) !== read(pb)) problems.push(`${label}: the two copies differ`);
  }
}

const brandOf = (file) => {
  const text = read(join(root, file));
  // nosemgrep: detect-non-literal-regexp -- the two names on this line
  return ["BRAND", "AREA"].map((name) => text.match(new RegExp(`export const ${name} = "([^"]+)"`))?.[1]).join(" · ");
};
const appBrand = brandOf(`${apps[0]}/constants/brand.ts`);
const portalBrand = brandOf("apps/merchant-portal/src/lib/brand.ts");
if (portalBrand !== appBrand) problems.push(`apps/merchant-portal/src/lib/brand.ts: "${portalBrand}", but the apps say "${appBrand}"`);

const COLOUR = /#[0-9a-fA-F]{3,8}\b|\brgba?\(/;
for (const app of apps) {
  for (const dir of ["app", "components", "lib", "hooks", "context", "constants"]) {
    for (const file of files(join(root, app, dir))) {
      if (!/\.(tsx?|jsx?)$/.test(file) || file.endsWith(join("constants", "theme.ts"))) continue;
      read(file).split("\n").forEach((line, i) => {
        if (COLOUR.test(line) && !/^\s*(\*|\/\/)/.test(line)) {
          problems.push(`${relative(root, file).replace(/\\/g, "/")}:${i + 1}: a colour literal; use a token from constants/theme.ts`);
        }
      });
    }
  }
}

const GRADIENT = /gradient/i;
/** The one gradient the look allows, and the only place its lighter green may be used. */
const GROUND = apps.map((app) => `${app}/components/brand/DeepGround.tsx`);
/** The same ground in the portal, and the two files that may lay it down. */
const PORTAL_GROUND = "apps/merchant-portal/src/components/brand/DeepGround.tsx";
const PORTAL_GROUND_USERS = ["apps/merchant-portal/src/components/ui/PageHeader.tsx", "apps/merchant-portal/src/app/login/page.tsx"];
const PORTAL_TOKENS = "apps/merchant-portal/src/app/globals.css";
/** The portal's approved blends, and on each the colours of what sits on it with the contrast each needs. */
const BLENDS = {
  sheet: { ink: 4.5, muted: 4.5 },
  plain: { ink: 4.5, "ink-2": 4.5, muted: 4.5, brand: 4.5, warn: 4.5, danger: 4.5 },
  lead: { ink: 4.5, "ink-2": 4.5, "muted-on-blend": 4.5, "warn-on-blend": 4.5, brand: 4.5 },
  mint: { ink: 4.5, "muted-on-blend": 4.5, "warn-on-blend": 4.5 },
  teal: { ink: 4.5, "muted-on-blend": 4.5, "warn-on-blend": 4.5 },
  sand: { ink: 4.5, "ink-2": 4.5, "muted-on-blend": 4.5, "warn-on-blend": 4.5 },
  warm: { ink: 4.5, "ink-2": 4.5, "muted-on-blend": 4.5, "warn-on-blend": 4.5 },
  open: { ink: 4.5, "ink-2": 4.5, "muted-on-blend": 4.5, "warn-on-blend": 4.5, brand: 4.5 },
  closed: { ink: 4.5, "ink-2": 4.5, "muted-on-blend": 4.5, "warn-on-blend": 4.5 },
  green: { "on-ink": 4.5 },
  live: { ink: 4.5 },
  amber: { ink: 3 },
  main: { "on-ink": 4.5 },
  soft: { "brand-strong": 4.5 },
  // Bars: their length is read against the figure printed beside or over them.
  today: {},
  earlier: {},
  progress: {},
};
const AWNING = "apps/merchant-portal/src/components/brand/Awning.tsx";
/** The two small marks that may be yellow: the light in the logo's home and the basket's count. */
const SPARK = ["apps/customer-app/components/brand/KMark.tsx", "apps/customer-app/components/brand/CountBadge.tsx", "apps/driver-app/components/brand/KMark.tsx"];
const PORTAL_SPARK = ["apps/merchant-portal/src/components/brand/KMark.tsx", "apps/merchant-portal/src/components/ui/CountBadge.tsx"];
const portal = "apps/merchant-portal/src";
const scanned = [
  ...apps.flatMap((app) => ["app", "components", "lib", "hooks", "context", "constants"].map((d) => join(root, app, d))),
  join(root, portal),
];
for (const file of scanned.flatMap((dir) => files(dir))) {
  if (!/\.(tsx?|jsx?|css)$/.test(file)) continue;
  const rel = relative(root, file).replace(/\\/g, "/");
  const lines = read(file).split("\n");
  lines.forEach((line, i) => {
    if (/^\s*(\*|\/\/|\/\*)/.test(line)) return;
    if (GRADIENT.test(line) && ![...GROUND, PORTAL_GROUND, AWNING].includes(rel) && !(rel === PORTAL_TOKENS && BLENDS[line.match(/^  --blend-([a-z]+): /)?.[1]])) {
      problems.push(`${rel}:${i + 1}: a gradient; ${rel.startsWith(portal) ? `the portal's are the approved blends, tokens in ${PORTAL_TOKENS}` : `the look has one, in ${GROUND[0]}`}`);
    }
    if (rel.endsWith("constants/theme.ts")) return;
    if (/\bdeepLight\b/.test(line) && !GROUND.includes(rel)) problems.push(`${rel}:${i + 1}: deepLight is the soft light on the green ground and nothing else`);
    if (/\bcolor\.spark\b/.test(line) && !SPARK.includes(rel)) problems.push(`${rel}:${i + 1}: yellow is a small mark in the logo and the basket count, never a field, a button or a word`);
  });
  if (GROUND.includes(rel)) {
    const text = lines.join("\n");
    const stops = [...text.matchAll(/stopColor=\{([^}]+)\}/g)].map((m) => m[1]);
    if ((text.match(/<RadialGradient\b/g) ?? []).length !== 1 || /LinearGradient/.test(text) || stops.join() !== "color.deepLight,color.deep") {
      problems.push(`${rel}: one soft light, from color.deepLight to color.deep, and no other gradient`);
    }
  }
  if (SPARK.includes(rel) && /(?<!backgroundC|[a-z]C)\bcolor:\s*color\.spark\b/.test(lines.join("\n"))) problems.push(`${rel}: a word in yellow; put ink on it instead`);
  if (rel.startsWith(`${portal}/`)) {
    lines.forEach((line, i) => {
      if (rel === PORTAL_TOKENS || /^\s*(\*|\/\/|\/\*)/.test(line)) return;
      if (/\bdeep-light\b/.test(line) && rel !== PORTAL_GROUND) problems.push(`${rel}:${i + 1}: deep-light is the soft light on the green ground and nothing else`);
      if (/-spark\b/.test(line) && !PORTAL_SPARK.includes(rel)) problems.push(`${rel}:${i + 1}: yellow is a small mark in the logo and the menu's counts, never a field, a button or a word`);
      if (/\btext-spark\b/.test(line)) problems.push(`${rel}:${i + 1}: a word in yellow; put ink on it instead`);
      if (/<(DeepGround|FeaturePanel)\b/.test(line) && !PORTAL_GROUND_USERS.includes(rel)) problems.push(`${rel}:${i + 1}: a second dark field; the green top (PageHeader) is the only one a page has`);
    });
    const headers = (lines.join("\n").match(/<DeepGround\b/g) ?? []).length;
    if (headers > 1) problems.push(`${rel}: ${headers} green grounds; a page has one`);
  }
  if (rel === AWNING) {
    const text = lines.join("\n");
    if ((text.match(/<linearGradient\b/g) ?? []).length !== 1 || /radialGradient|-gradient\(/.test(text)) problems.push(`${rel}: one shading for the stripes and no other gradient`);
  }
  if (rel === PORTAL_GROUND) {
    const text = lines.join("\n");
    const stops = [...text.matchAll(/stop-color:var\(--color-([a-z-]+)\)/g)].map((m) => m[1]);
    if ((text.match(/<radialGradient\b/g) ?? []).length !== 1 || /linearGradient|linear-gradient/.test(text) || stops.join() !== "deep-light,deep") {
      problems.push(`${rel}: one soft light, from deep-light to deep, and no other gradient`);
    }
  }
}

const css = read(join(root, PORTAL_TOKENS));
const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
};
for (const [name, texts] of Object.entries(BLENDS)) {
  const stops = css.match(new RegExp(`^  --blend-${name}: (.+);$`, "m"))?.[1].match(/#[0-9a-f]{6}\b/g) ?? [];
  if (stops.length < 2) problems.push(`${PORTAL_TOKENS}: --blend-${name} is missing, or its stops are not six-digit hex colours`);
  for (const [text, floor] of Object.entries(texts)) {
    const colour = css.match(new RegExp(`--color-${text}: (#[0-9a-f]{6});`))?.[1];
    for (const stop of stops) {
      const ratio = colour ? contrast(colour, stop) : 0;
      if (ratio < floor) problems.push(`${PORTAL_TOKENS}: ${text} on --blend-${name} is ${ratio.toFixed(2)}:1 at ${stop}, under ${floor}:1`);
    }
  }
}

/** What the portal copied from the customer app (Next.js cannot import a file from outside its own app), and the driver app's font. */
const COPIES = [
  ["apps/customer-app/components/brand/k-route.ts", "apps/merchant-portal/src/components/brand/k-route.ts"],
  ["apps/customer-app/assets/fonts/Geist-ExtraBold.ttf", "apps/merchant-portal/src/fonts/Geist-ExtraBold.ttf"],
  ["apps/customer-app/assets/fonts/Geist-ExtraBold.ttf", "apps/driver-app/assets/fonts/Geist-ExtraBold.ttf"],
  // Every picture the driver app holds is the customer app's own file.
  ...files(join(root, "apps/driver-app/assets/images/look")).map((f) => `assets/images/look/${relative(join(root, "apps/driver-app/assets/images/look"), f)}`).map((f) => [`apps/customer-app/${f}`, `apps/driver-app/${f}`]),
  ["apps/customer-app/assets/images/look/13-vehicle-scooter.png", "apps/merchant-portal/src/images/scooter.png"],
  ["apps/customer-app/assets/images/look/15-object-basket.png", "apps/merchant-portal/src/images/basket.png"],
  ["apps/customer-app/assets/images/look/16-object-pharmacy-bag.png", "apps/merchant-portal/src/images/pharmacy-bag.png"],
  ["apps/customer-app/assets/images/look/17-object-parcel.png", "apps/merchant-portal/src/images/parcel.png"],
];
for (const [from, to] of COPIES) {
  const same = existsSync(join(root, from)) && existsSync(join(root, to)) && (from.endsWith(".ts") ? read(join(root, from)) === read(join(root, to)) : readFileSync(join(root, from)).equals(readFileSync(join(root, to))));
  if (!same) problems.push(`${to}: not the same as ${from}; copy it again`);
}

/** The portal's own larger renders of three of the app's tiles (marketing/brand/kasi-move/3d/render.sh), and nothing else. */
const PORTAL_IMAGES = `${portal}/images`;
const PORTAL_RENDERS = ["kota.png", "fashion.png", "hardware.png"];
const allowed = [...PORTAL_RENDERS, ...COPIES.map(([, to]) => to).filter((to) => to.startsWith(PORTAL_IMAGES)).map((to) => to.slice(PORTAL_IMAGES.length + 1))];
const present = files(join(root, PORTAL_IMAGES)).map((f) => relative(join(root, PORTAL_IMAGES), f).replace(/\\/g, "/"));
for (const name of present.filter((n) => !allowed.includes(n))) problems.push(`${PORTAL_IMAGES}/${name}: not one of the portal's pictures, which are our own renders`);
for (const name of PORTAL_RENDERS) {
  if (!present.includes(name)) problems.push(`${PORTAL_IMAGES}/${name}: missing; render it again`);
  else if (statSync(join(root, PORTAL_IMAGES, name)).size > 36 * 1024) problems.push(`${PORTAL_IMAGES}/${name}: over its 36 KB limit`);
}

const LOOK = "apps/customer-app/assets/images/look";
const slots = [...read(join(root, "apps/customer-app/constants/pictures.ts")).matchAll(/"(\d\d-[a-z-]+\.png)"/g)].map((m) => m[1]);
const prompts = read(join(root, "docs/ui/kasi-move/new-look/image-prompts.md"));
const limits = new Map([...prompts.matchAll(/under (\d+) KB\n[^\n]*\n- Save as `([^`]+)`/g)].map((m) => [m[2], Number(m[1])]));
if (slots.length !== 20 || slots.some((name) => !limits.has(name)) || limits.size !== slots.length) {
  problems.push(`apps/customer-app/constants/pictures.ts: its ${slots.length} picture files are not the ${limits.size} in image-prompts.md`);
}
for (const file of files(join(root, LOOK))) {
  const name = relative(join(root, LOOK), file).replace(/\\/g, "/");
  if (name === "README.md") continue;
  if (!slots.includes(name)) problems.push(`${LOOK}/${name}: not one of the picture slots in constants/pictures.ts, so it would never show`);
  else if (statSync(file).size > limits.get(name) * 1024) problems.push(`${LOOK}/${name}: ${Math.ceil(statSync(file).size / 1024)} KB, over its ${limits.get(name)} KB limit`);
}

/** Not a page: the boxes a delivery code is typed into, on a white card. */
const PLAIN = new Set(["apps/driver-app/components/JobKit.tsx"]);
for (const file of apps.flatMap((app) => ["app", "components"].flatMap((d) => files(join(root, app, d))))) {
  const rel = relative(root, file).replace(/\\/g, "/");
  if (!rel.endsWith(".tsx") || PLAIN.has(rel)) continue;
  const text = read(file);
  const page = text.split("\n").some((line) => /\bflex: 1\b/.test(line) && /backgroundColor: color\.surface\b/.test(line));
  if (page && !/<(PageGround|OnGround)\b/.test(text)) problems.push(`${rel}: a plain page; put PageGround first on it (components/brand/PageGround.tsx)`);
}
const theme = Object.fromEntries([...read(join(root, apps[0], "constants/theme.ts")).matchAll(/^ {2}(\w+): "(#[0-9A-Fa-f]{6})"/gm)].map((m) => [m[1], m[2]]));
for (const tone of ["surface", "traceFar", "traceNear", "traceRoute"]) {
  for (const ink of ["ink", "ink2", "muted", "brand", "danger"]) {
    const ratio = theme[tone] && theme[ink] ? contrast(theme[ink], theme[tone]) : 0;
    if (ratio < 4.5) problems.push(`constants/theme.ts: ${ink} on ${tone} is ${ratio.toFixed(2)}:1, under 4.5:1; words pass over the page's ground`);
  }
}

if (problems.length) {
  console.error(`The apps' look has drifted (${problems.length}):`);
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}
console.log(`Theme and components/ui are identical in ${apps.join(" and ")}, no screen writes its own colour, no page is plain, the green ground's soft light is the apps' only gradient, the portal's others are its approved blends with readable text at every stop, yellow stays a small mark, the green top is the portal's only dark field, its logo, font and pictures are the customer app's or our own renders, and every picture is in its slot and under its weight.`);
