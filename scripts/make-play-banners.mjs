#!/usr/bin/env node
/**
 * Draws the two banners ("feature graphics") that Google Play shows with each app's listing, from
 * artwork the apps already use: the logo, Geist ExtraBold, the greens of constants/theme.ts and our
 * own 3D renders. Google asks for 1024 x 500 px, a 24-bit PNG or JPEG with no transparency, the
 * important parts away from the edges, and no ranking, price, store badge or picture of a phone
 * (support.google.com/googleplay/android-developer/answer/9866151, read 23 December 2026).
 *
 * Run from the repository root after changing the words, the logo or a render:
 *
 *   node scripts/make-play-banners.mjs
 *
 * It uses sharp, like make-app-icons.mjs, and fails if a banner would not meet the size rule.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";

const root = join(import.meta.dirname, "..");
const brand = join(root, "marketing", "brand", "kasi-move");
const look = join(root, "apps", "customer-app", "assets", "images", "look");
const fontfile = join(root, "apps", "customer-app", "assets", "fonts", "Geist-ExtraBold.ttf");
const [W, H] = [1024, 500];

const BANNERS = [
  {
    out: "customer-feature-1024x500.png",
    light: "#0F523B", ground: "#06281D", mark: "customer/mark.svg",
    name: "Kasi Move", headline: "Kasi,\nlet’s move.", size: 66, top: 188, markLeft: 60, shadows: [[762, 432, 215, 18]], line: "Rides, food and shopping",
    pictures: [{ file: "01-welcome-rider.png", width: 420, left: 548, top: 62 }],
  },
  {
    out: "driver-feature-1024x500.png",
    light: "#0F7D58", ground: "#0B6B4B", mark: "driver/mark.svg",
    name: "Kasi Move Driver", headline: "Drive and\ndeliver in\nyour kasi.", size: 54, top: 184, markLeft: 76, shadows: [[770, 372, 200, 20], [642, 428, 118, 13]], line: "For approved drivers and riders",
    pictures: [
      { file: "12-vehicle-bakkie.png", width: 410, left: 556, top: 138 },
      { file: "13-vehicle-scooter.png", width: 250, left: 520, top: 292 },
    ],
  },
];

/** Text as a picture, from the app's own heading font, `size` px high per line. */
const text = (words, size, colour) =>
  // nosemgrep: html-in-template-string -- our own words, drawn by Pango, never shown to a browser
  sharp({ text: { text: `<span foreground="${colour}">${words}</span>`, font: `Geist ExtraBold ${size}`, fontfile, rgba: true, dpi: 72, spacing: -Math.round(size * 0.16) } }).png().toBuffer();

for (const b of BANNERS) {
  // nosemgrep: html-in-template-string -- a drawing with our own numbers in it, never shown to a browser
  const shadows = b.shadows.map(([x, y, rx, ry]) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="#000" fill-opacity=".22"/>`).join("");
  // nosemgrep: html-in-template-string -- the same drawing
  const ground = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><defs>
    <radialGradient id="l" cx="0.72" cy="0.45" r="0.7"><stop offset="0" stop-color="${b.light}"/><stop offset="1" stop-color="${b.ground}"/></radialGradient>
    <pattern id="d" width="32" height="32" patternUnits="userSpaceOnUse"><circle cx="16" cy="16" r="1.6" fill="#3FD18F" fill-opacity=".22"/></pattern></defs>
    <rect width="${W}" height="${H}" fill="url(#l)"/><rect width="${W}" height="${H}" fill="url(#d)"/>
    ${shadows}</svg>`);
  const layers = [
    { input: await sharp(readFileSync(join(brand, b.mark)), { density: 144 }).resize(76, 76, { fit: "contain", background: "#0000" }).png().toBuffer(), left: b.markLeft, top: 74 },
    { input: await text(b.name, 34, "#FFFFFF"), left: b.markLeft + 88, top: 97 },
    { input: await text(b.headline, b.size, "#FFFFFF"), left: 76, top: b.top },
    { input: await text(b.line, 25, "#D6EFE3"), left: 76, top: 396 },
  ];
  for (const p of b.pictures) layers.push({ input: await sharp(join(look, p.file)).resize({ width: p.width }).png().toBuffer(), left: p.left, top: p.top });
  const file = join(brand, "play", b.out);
  await sharp(ground).composite(layers).flatten({ background: b.ground }).removeAlpha().png({ compressionLevel: 9 }).toFile(file);
  const made = await sharp(file).metadata();
  if (made.width !== W || made.height !== H || made.hasAlpha) throw new Error(`${b.out} is ${made.width}x${made.height}, alpha ${made.hasAlpha}: Google Play refuses it`);
  console.log(`marketing/brand/kasi-move/play/${b.out}  ${made.width}x${made.height}, no transparency`);
}
