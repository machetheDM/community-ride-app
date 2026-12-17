#!/usr/bin/env node
/**
 * Keeps the apps' look in one place (AGENTS.md, Conventions, "The look"). Two checks:
 *
 * 1. The customer app and the operator app keep identical copies of the theme
 *    (constants/theme.ts) and the shared components (components/ui/). Two copies, not a
 *    package, because Metro and the Expo web preview resolve app-local files without any
 *    workspace configuration. It fails when a file differs or exists in one app only.
 * 2. No screen writes its own colour: a hex or rgb() literal anywhere in an app outside
 *    constants/theme.ts fails, so every colour is a named token whose contrast was measured.
 *
 *   node scripts/check-app-look.mjs
 */
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = join(import.meta.dirname, "..");
const apps = ["apps/customer-app", "apps/driver-app"];
const shared = ["constants/theme.ts", "components/ui"];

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

if (problems.length) {
  console.error(`The apps' look has drifted (${problems.length}):`);
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}
console.log(`Theme and components/ui are identical in ${apps.join(" and ")}, and no screen writes its own colour.`);
