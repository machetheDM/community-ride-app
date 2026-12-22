#!/usr/bin/env node
/**
 * Keeps the apps' look in one place (AGENTS.md, Conventions, "The look"). Two checks:
 *
 * 1. The customer app and the operator app keep identical copies of the theme
 *    (constants/theme.ts), the brand and area (constants/brand.ts) and the shared
 *    components (components/ui/). Two copies, not a package, because Metro and the Expo
 *    web preview resolve app-local files without any workspace configuration. It fails
 *    when a file differs or exists in one app only.
 * 2. No screen writes its own colour: a hex or rgb() literal anywhere in an app outside
 *    constants/theme.ts fails, so every colour is a named token whose contrast was measured.
 * 3. No gradient anywhere in the apps or the portal (a gradient class, CSS gradient or
 *    LinearGradient), outside comments. One exception, the owner's decision of 22 December 2026:
 *    the soft light on the customer app's deep green ground, drawn once in
 *    components/brand/DeepGround.tsx from `deepLight` to `deep`. `deepLight` is used nowhere else.
 * 4. The portal's dark feature panel (owner's decision, 19 December 2026): a portal file renders
 *    `<FeaturePanel` at most once, so a page has at most one dark panel.
 * 5. The portal's product name and area (src/lib/brand.ts) are the apps'.
 * 6. Yellow (`spark`) stays a small mark (the owner's decision, 22 December 2026): only the logo's
 *    light and the basket's count use it, so it can never become a field, a button or a word.
 * 7. Each generated picture in the customer app sits in its named slot (constants/pictures.ts) and
 *    under its weight (docs/ui/kasi-move/new-look/image-prompts.md): a misspelled name would never
 *    show, and a heavy file costs customers data.
 *
 *   node scripts/check-app-look.mjs
 */
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = join(import.meta.dirname, "..");
const apps = ["apps/customer-app", "apps/driver-app"];
const shared = ["constants/theme.ts", "constants/brand.ts", "components/ui"];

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
const GROUND = "apps/customer-app/components/brand/DeepGround.tsx";
/** The two small marks that may be yellow: the light in the logo's home and the basket's count. */
const SPARK = ["apps/customer-app/components/brand/KMark.tsx", "apps/customer-app/components/brand/CountBadge.tsx"];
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
    if (GRADIENT.test(line) && rel !== GROUND) problems.push(`${rel}:${i + 1}: a gradient; the look has one, in ${GROUND}`);
    if (rel.endsWith("constants/theme.ts")) return;
    if (/\bdeepLight\b/.test(line) && rel !== GROUND) problems.push(`${rel}:${i + 1}: deepLight is the soft light on the green ground and nothing else`);
    if (/\bcolor\.spark\b/.test(line) && !SPARK.includes(rel)) problems.push(`${rel}:${i + 1}: yellow is a small mark in the logo and the basket count, never a field, a button or a word`);
  });
  if (rel === GROUND) {
    const text = lines.join("\n");
    const stops = [...text.matchAll(/stopColor=\{([^}]+)\}/g)].map((m) => m[1]);
    if ((text.match(/<RadialGradient\b/g) ?? []).length !== 1 || /LinearGradient/.test(text) || stops.join() !== "color.deepLight,color.deep") {
      problems.push(`${rel}: one soft light, from color.deepLight to color.deep, and no other gradient`);
    }
  }
  if (SPARK.includes(rel) && /(?<!backgroundC|[a-z]C)\bcolor:\s*color\.spark\b/.test(lines.join("\n"))) problems.push(`${rel}: a word in yellow; put ink on it instead`);
  if (rel.startsWith(portal)) {
    const panels = (lines.join("\n").match(/<FeaturePanel\b/g) ?? []).length;
    if (panels > 1) problems.push(`${rel}: ${panels} FeaturePanels; a portal page has at most one dark panel`);
  }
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

if (problems.length) {
  console.error(`The apps' look has drifted (${problems.length}):`);
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}
console.log(`Theme and components/ui are identical in ${apps.join(" and ")}, no screen writes its own colour, the green ground's soft light is the only gradient, yellow stays a small mark, no portal page has more than one dark panel, and every picture is in its slot and under its weight.`);
