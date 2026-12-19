// node --test scripts/tests/ (CI's lint job). gaps.md item 16: a renamed job must fail.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { jobCheckNames, missingRequiredChecks } from "../check-required-checks.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (p) => readFileSync(path.join(root, p), "utf8");
const record = JSON.parse(read("docs/security/branch-protection.json"));
const ci = read(".github/workflows/ci.yml");
const security = read(".github/workflows/security.yml");

test("the workflows as they are report every required check", () => {
  assert.deepEqual(missingRequiredChecks(record, [ci, security]), []);
});

test("names a matrix job the way GitHub does, values in the entry's order", () => {
  const names = jobCheckNames(ci);
  assert.ok(names.includes("Images build (api, apps/api/Dockerfile)"));
  assert.ok(names.includes("Images build (migrate, packages/db/Dockerfile)"));
  assert.ok(!names.includes("Images build"));
});

test("fails when a required job is renamed", () => {
  const renamed = ci.replace("    name: Unit Tests\n", "    name: Unit tests\n");
  assert.notEqual(renamed, ci, "the fixture edit must apply");
  assert.deepEqual(missingRequiredChecks(record, [renamed, security]), ["Unit Tests"]);
});

test("fails when a matrix entry of a required job changes", () => {
  const moved = ci.replace("file: apps/merchant-portal/Dockerfile", "file: apps/portal/Dockerfile");
  assert.notEqual(moved, ci);
  assert.deepEqual(missingRequiredChecks(record, [moved, security]), ["Images build (portal, apps/merchant-portal/Dockerfile)"]);
});

test("fails when a whole workflow is missing", () => {
  const missing = missingRequiredChecks(record, [ci]);
  assert.ok(missing.includes("SAST: CodeQL"));
  assert.ok(missing.includes("Secrets: Gitleaks (full history)"));
});

test("reads plain matrix axes as their product, and a job with no name by its id", () => {
  const yaml = [
    "on: push",
    "jobs:",
    "  unit:",
    "    strategy:",
    "      matrix:",
    "        os: [ubuntu-latest, windows-latest]",
    "        node:",
    "          - 22",
    "          - 24",
    "    runs-on: ${{ matrix.os }}",
    "  plain:",
    "    runs-on: ubuntu-latest",
    "",
  ].join("\n");
  assert.deepEqual(jobCheckNames(yaml), [
    "unit (ubuntu-latest, 22)",
    "unit (ubuntu-latest, 24)",
    "unit (windows-latest, 22)",
    "unit (windows-latest, 24)",
    "plain",
  ]);
});

test("refuses a matrix it cannot read rather than guessing a name", () => {
  const yaml = ["jobs:", "  x:", "    name: X", "    strategy:", "      matrix: ${{ fromJSON(needs.a.outputs.m) }}", ""].join("\n");
  // `matrix:` with a value on the same line is not a block; the job is then plain.
  assert.deepEqual(jobCheckNames(yaml), ["X"]);
  const fromExpr = ["jobs:", "  x:", "    name: X", "    strategy:", "      matrix:", "        os: ${{ fromJSON(x) }}", ""].join("\n");
  assert.throws(() => jobCheckNames(fromExpr), /extend this script/);
});

test("refuses a record without required checks", () => {
  assert.throws(() => missingRequiredChecks({ response: {} }, [ci]), /no response.required_status_checks/);
});
