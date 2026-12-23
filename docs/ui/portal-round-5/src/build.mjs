/** Draws the mock-ups with headless Chrome and a throwaway profile: node docs/ui/portal-round-5/src/build.mjs <chrome.exe> [a|b|c|a-board ...] */
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import sharp from "sharp";
const run = promisify(execFile);
const [chrome, ...only] = process.argv.slice(2);
const here = import.meta.dirname;
const SIZE = { overview: [1440, 1545], tablet: [820, 1900], board: [1440, 1060] };
async function draw(d, name, html, [w, h]) {
  const file = join(here, `_${d}-${name}.html`), dir = mkdtempSync(join(tmpdir(), "mock-")), png = join(dir, "s.png");
  writeFileSync(file, html);
  try {
    await run(chrome, ["--headless=new", `--user-data-dir=${dir}`, "--no-first-run", "--hide-scrollbars", "--force-device-scale-factor=1.5", `--window-size=${w},${h}`, `--screenshot=${png}`, pathToFileURL(file).href], { timeout: 45000 });
    const info = await sharp(png).webp({ quality: 86 }).toFile(join(here, "..", `${d}-${name}.webp`));
    console.log(d, name, info.width, info.height, `${Math.round(info.size / 1024)} KB`);
  } finally {
    unlinkSync(file);
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}
for (const pick of only.length ? only : ["a", "b", "c"]) {
  const [d, one] = pick.split("-");
  const { default: screens, size = {} } = await import(`./${d}.mjs`);
  await Promise.all(Object.entries(screens).filter(([name]) => !one || name === one).map(([name, html]) => draw(d, name, html, size[name] ?? SIZE[name])));
}
