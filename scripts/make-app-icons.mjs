#!/usr/bin/env node
/**
 * Renders the Kasi Move apps' launcher icons, splash and favicon from their SVG sources
 * (marketing/brand/kasi-move, drawn from the mark in marketing/pamphlets). The SVGs are
 * the source; the PNGs are committed so a build needs no rendering step. Run from the
 * repository root after changing a source:
 *
 *   node scripts/make-app-icons.mjs
 *
 * It uses sharp, which Next.js already installs in the root node_modules, so it adds no
 * dependency. The sizes are the ones Expo asks for (SDK 58): a 1024 px square icon with
 * no transparency (the App Store refuses one), 1024 px adaptive-icon layers for Android,
 * a 1024 px splash image that expo-splash-screen shows at `imageWidth`, a 48 px favicon
 * for the web preview and a 96 px white status-bar icon for notifications. It also writes
 * the 512 px store icon Google Play asks for in the listing (marketing/brand/kasi-move/play).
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
const CHARCOAL = "#1c2128";

/** [source file, output file, size in px, opaque] */
const outputs = (app) => [
  [`${app}/icon.svg`, "icon.png", 1024, true],
  [`${app}/adaptive-foreground.svg`, "adaptive-foreground.png", 1024, false],
  [`${app}/adaptive-background.svg`, "adaptive-background.png", 1024, true],
  [`${app}/adaptive-monochrome.svg`, "adaptive-monochrome.png", 1024, false],
  [`${app}/mark.svg`, "splash.png", 1024, false],
  [`${app}/mark.svg`, "favicon.png", 48, false],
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
    if (opaque) image = image.flatten({ background: CHARCOAL }).removeAlpha();
    await image.png({ compressionLevel: 9 }).toFile(join(out, png));
    console.log(`${dir}/assets/images/${png}  ${size}x${size}`);
  }
  // Google Play's listing icon: 512 px, full bleed; Play rounds the corners itself.
  const play = join(source, "play");
  mkdirSync(play, { recursive: true });
  await sharp(readFileSync(join(source, name, "icon.svg")), { density: 72 * (512 / 1024) })
    .resize(512, 512)
    .flatten({ background: CHARCOAL })
    .removeAlpha()
    .png({ compressionLevel: 9 })
    .toFile(join(play, `${name}-icon-512.png`));
  console.log(`marketing/brand/kasi-move/play/${name}-icon-512.png  512x512`);
}
