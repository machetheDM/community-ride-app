#!/usr/bin/env node
/**
 * Renders the Kasi Move apps' launcher icons, splash and favicon from their SVG sources
 * (marketing/brand/kasi-move). The customer app wears the K route (the owner's choice, 22
 * December 2026; its SVGs are written by docs/ui/kasi-move/new-look/src/app-icons.mjs); the
 * store dashboard wears it too (the owner's choice A, 23 December 2026), from the same SVGs; the
 * driver app wears it on live green, starting at a steering wheel (the owner's choice, 28 December
 * 2026; written by the same script), over the customer app's splash. driver/mark.svg, the
 * pamphlets' mark, is what the Play banners still draw (make-play-banners.mjs). portal/ holds the dashboard's former icon, not
 * rendered any more, for going back to it. The SVGs are the source; the PNGs are committed so a build needs no rendering step. Run from the
 * repository root after changing a source:
 *
 *   node scripts/make-app-icons.mjs
 *
 * It uses sharp, which Next.js already installs in the root node_modules, so it adds no
 * dependency. The sizes are the ones Expo asks for (SDK 58): a 1024 px square icon with
 * no transparency (the App Store refuses one), 1024 px adaptive-icon layers for Android,
 * a 1024 px splash image that expo-splash-screen shows at `imageWidth`, a 48 px favicon
 * for the web preview and a 96 px white status-bar icon for notifications. It also writes
 * the 512 px store icon Google Play asks for in the listing (marketing/brand/kasi-move/play),
 * and the store dashboard's install icons (apps/merchant-portal: 192 and 512 px with round
 * corners, a 512 px maskable one with the mark in the safe middle, and Apple's 180 px).
 */
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

let sharp;
try {
  sharp = (await import("sharp")).default;
} catch {
  console.error("sharp is not installed: run `npm ci` at the repository root first (Next.js brings it).");
  process.exit(1);
}

const root = join(import.meta.dirname, "..");
const source = join(root, "marketing", "brand", "kasi-move");
/** Under an opaque icon, where the drawing leaves nothing: each app's own ground (theme.ts `deep` and `live`). */
const GROUND = { customer: "#06281d", driver: "#3fd18f" };

/** [source file, output file, size in px, opaque] */
const outputs = (app) => [
  [`${app}/icon.svg`, "icon.png", 1024, true],
  [`${app}/adaptive-foreground.svg`, "adaptive-foreground.png", 1024, false],
  [`${app}/adaptive-background.svg`, "adaptive-background.png", 1024, true],
  [`${app}/adaptive-monochrome.svg`, "adaptive-monochrome.png", 1024, false],
  // Both apps open the same way: the K without its rings, which each app's own splash moves on from.
  ["customer/splash.svg", "splash.png", 1024, false],
  [`${app}/favicon.svg`, "favicon.png", 48, false],
  ["notification.svg", "notification-icon.png", 96, false],
];

const apps = { customer: "apps/customer-app", driver: "apps/driver-app" };
for (const [name, dir] of Object.entries(apps)) {
  const out = join(root, dir, "assets", "images");
  mkdirSync(out, { recursive: true });
  for (const [svg, png, size, opaque] of outputs(name)) {
    // Rendered at the SVG's own density scaled to the target, so small sizes stay sharp.
    const input = readFileSync(join(source, svg));
    const meta = await sharp(input).metadata();
    let image = sharp(input, { density: Math.max(72, (72 * size) / meta.width) }).resize(size, size);
    if (opaque) image = image.flatten({ background: GROUND[name] }).removeAlpha();
    await image.png({ compressionLevel: 9 }).toFile(join(out, png));
    console.log(`${dir}/assets/images/${png}  ${size}x${size}`);
  }
  // Google Play's listing icon: 512 px, full bleed; Play rounds the corners itself.
  const play = join(source, "play");
  mkdirSync(play, { recursive: true });
  await sharp(readFileSync(join(source, name, "icon.svg")), { density: 72 * (512 / 1024) })
    .resize(512, 512)
    .flatten({ background: GROUND[name] })
    .removeAlpha()
    .png({ compressionLevel: 9 })
    .toFile(join(play, `${name}-icon-512.png`));
  console.log(`marketing/brand/kasi-move/play/${name}-icon-512.png  512x512`);
}

// The store dashboard, installed from the browser (src/app/manifest.ts): the customer app's K route.
const portal = join(root, "apps", "merchant-portal");
const tile = readFileSync(join(source, "customer", "icon.svg"));
const render = (svg, size) => sharp(svg, { density: (72 * size) / 1024 }).resize(size, size);
for (const size of [192, 512]) {
  // nosemgrep: html-in-template-string -- a drawing with our own numbers in it, never shown to a browser
  const corners = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" rx="${size * 0.22}"/></svg>`);
  const square = await render(tile, size).png().toBuffer();
  await sharp(square).composite([{ input: corners, blend: "dest-in" }]).png({ compressionLevel: 9 }).toFile(join(portal, "public", "icons", `icon-${size}.png`));
}
const foreground = await render(readFileSync(join(source, "customer", "adaptive-foreground.svg")), 512).png().toBuffer();
await render(readFileSync(join(source, "customer", "adaptive-background.svg")), 512)
  .composite([{ input: foreground }])
  .flatten({ background: GROUND.customer }).removeAlpha().png({ compressionLevel: 9 })
  .toFile(join(portal, "public", "icons", "icon-maskable-512.png"));
await render(tile, 180).flatten({ background: GROUND.customer }).removeAlpha().png({ compressionLevel: 9 }).toFile(join(portal, "src", "app", "apple-icon.png"));
console.log("apps/merchant-portal: icon-192, icon-512, icon-maskable-512, apple-icon");
