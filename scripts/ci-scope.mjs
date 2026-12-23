#!/usr/bin/env node
/**
 * Says how much of CI a change needs, so a private repository's Actions minutes last the month.
 *
 *   code    false only when every changed file is a note or a picture nothing builds from
 *   images  true when a file that shapes a container image changed; other changes reach the
 *           images in deploy.yml, which builds and scans them before anything can go live
 *
 * Anything it cannot read counts as "run everything". Lint always runs in full: it reads docs/.
 * Reads the changed files from stdin, one per line.
 */
import { appendFileSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const NOTE = [/^docs\//, /^marketing\/.*\.(md|webp|png|jpe?g|pdf)$/, /^[^/]+\.md$/];
const IMAGE = [
  /(^|\/)Dockerfile$/, /(^|\/)\.dockerignore$/, /(^|\/)package(-lock)?\.json$/, /(^|\/)next\.config\.[a-z]+$/,
  /(^|\/)tsconfig[^/]*\.json$/, /^turbo\.json$/, /^\.npmrc$/, /^apps\/[^/]+\/public\//, /^\.github\/workflows\/ci\.yml$/,
];

export function scope(files) {
  const changed = files.map((f) => f.trim()).filter(Boolean);
  if (changed.length === 0) return { code: true, images: true };
  return {
    code: !changed.every((f) => NOTE.some((r) => r.test(f))),
    images: changed.some((f) => IMAGE.some((r) => r.test(f))),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { code, images } = scope(readFileSync(0, "utf8").split("\n"));
  const lines = `code=${code}\nimages=${images}\n`;
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, lines);
  console.log(lines.trim());
}
