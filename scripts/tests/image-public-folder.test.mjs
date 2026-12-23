// node --test scripts/tests/ (CI's lint job). PRACTICES DSO-2: an image that builds can still miss files.
//
// Next's standalone output leaves public/ out, and `next dev` and `next start` serve it anyway, so a
// Dockerfile that forgets the folder shows only in the running image: the portal's install icons
// answered 404 there until 23 December 2026. This reads the Dockerfiles; it does not run an image.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (p) => readFileSync(path.join(root, p), "utf8").replaceAll("\r\n", "\n");

/** True when the last stage, the one that ships, copies the app's public folder to where server.js looks. */
function shipsPublicFolder(dockerfile, app) {
  const lastStage = dockerfile.split(/^FROM /m).at(-1);
  return lastStage.split("\n").some((line) => {
    const [instruction, ...args] = line.trim().split(/\s+/);
    const [from, to] = args.filter((arg) => !arg.startsWith("--"));
    return (
      instruction === "COPY" &&
      args.includes("--from=builder") &&
      from === `/repo/apps/${app}/public` &&
      to === `./apps/${app}/public`
    );
  });
}

/** The .dockerignore lines that would keep a file out of the build: `*`, `?`, `**` and a parent folder. */
function ignoredBy(dockerignore, file) {
  const patterns = dockerignore.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#") && !l.startsWith("!"));
  return patterns.filter((pattern) => {
    const source = pattern
      .replace(/^\/|\/$/g, "")
      .replace(/[.+^${}()|[\]\\]/g, "\\$&")
      .replace(/\*\*\/|\*\*|\*|\?/g, (m) => ({ "**/": "(?:.*/)?", "**": ".*", "*": "[^/]*", "?": "[^/]" })[m]);
    return new RegExp(`^${source}(?:/|$)`).test(file);
  });
}

const images = readdirSync(path.join(root, "apps")).filter(
  (app) => existsSync(path.join(root, "apps", app, "Dockerfile")) && existsSync(path.join(root, "apps", app, "public")),
);
const portal = read("apps/merchant-portal/Dockerfile");
const icons = [...read("apps/merchant-portal/src/app/manifest.ts").matchAll(/src:\s*"(\/[^"]+)"/g)].map((m) => m[1]);

test("every image whose app has a public folder ships it", () => {
  assert.ok(images.includes("merchant-portal"), "the portal has a Dockerfile and a public folder");
  for (const app of images) {
    assert.ok(shipsPublicFolder(read(`apps/${app}/Dockerfile`), app), `apps/${app}/Dockerfile's last stage must copy apps/${app}/public`);
  }
});

test("the icons the portal's manifest names exist and reach the build", () => {
  assert.ok(icons.length >= 3, "the manifest names its icons");
  for (const icon of icons) {
    const file = `apps/merchant-portal/public${icon}`;
    assert.ok(existsSync(path.join(root, file)), `${file} is missing`);
    assert.deepEqual(ignoredBy(read(".dockerignore"), file), [], `.dockerignore keeps ${file} out of the image`);
  }
});

test("fails when the copy is removed, commented out or left in an earlier stage", () => {
  const line = portal.split("\n").find((l) => l.startsWith("COPY") && l.includes("/public "));
  assert.ok(line, "the fixture edits must apply");
  const without = portal.replace(`${line}\n`, "");
  assert.equal(shipsPublicFolder(without, "merchant-portal"), false);
  assert.equal(shipsPublicFolder(portal.replace(line, `# ${line}`), "merchant-portal"), false);
  assert.equal(shipsPublicFolder(without.replace(/^FROM /m, `FROM scratch\n${line}\nFROM `), "merchant-portal"), false);
});

test("reads the .dockerignore patterns that would hide the icons", () => {
  const icon = "apps/merchant-portal/public/icons/icon-192.png";
  for (const pattern of ["**/public", "apps/*/public", "**/*.png", "apps/merchant-portal/public/"]) {
    assert.deepEqual(ignoredBy(pattern, icon), [pattern]);
  }
  assert.deepEqual(ignoredBy("*.png\npublic\nicons", icon), [], "without **/ a pattern matches from the root only");
});
