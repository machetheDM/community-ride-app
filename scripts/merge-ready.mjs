#!/usr/bin/env node
/**
 * Says whether a pull request may be merged (PRACTICES DSO-1, ADR 0020).
 *
 * GitHub refused a merge until main's required checks passed, while this repository was
 * public. On the owner's plan a private one has no branch protection, so `gh pr merge` merges
 * with a failed check, or before any has reported. Run this first: it fails unless every check
 * in docs/security/required-checks.json passed and nothing else failed, and it prints a merge
 * command tied to the commit it looked at. It is a habit, not a lock: nothing makes anyone run it.
 *
 * Usage: node scripts/merge-ready.mjs <pull request number>
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * The reasons not to merge; empty when there are none. `reported` is `gh pr checks --json name,bucket`.
 * A skipped job counts as passed, as it did for GitHub: ci-scope.mjs skips what a change cannot
 * affect. A matrix skipped as a whole reports its plain name only ("Images build").
 */
export function problems(required, reported) {
  if (!Array.isArray(required) || required.length === 0) throw new Error("the list of required checks is empty");
  const bucketsOf = (name) => reported.filter((c) => c.name === name).map((c) => c.bucket);
  const missing = required.filter((name) => {
    if (bucketsOf(name).length) return false;
    const matrix = bucketsOf(name.replace(/ \([^()]*\)$/, ""));
    return !(matrix.length && matrix.every((b) => b === "skipping"));
  });
  const notPassed = reported.filter((c) => c.bucket !== "pass" && c.bucket !== "skipping");
  return [...missing.map((name) => `${name}: has not reported`), ...notPassed.map((c) => `${c.name}: ${c.bucket}`)];
}

function gh(...args) {
  try {
    return execFileSync("gh", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  } catch (e) {
    // `gh pr checks` exits non-zero when a check failed or is pending, and still prints the list.
    if (args[1] === "checks" && e.stdout?.trim().startsWith("[")) return e.stdout;
    throw new Error(e.stderr?.trim() || e.message);
  }
}

function main([number]) {
  if (!/^\d+$/.test(number ?? "")) throw new Error("usage: node scripts/merge-ready.mjs <pull request number>");
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const { checks } = JSON.parse(readFileSync(path.join(root, "docs/security/required-checks.json"), "utf8"));
  // The commit first: one pushed while the checks are read makes the merge command refuse.
  const pr = JSON.parse(gh("pr", "view", number, "--json", "headRefOid,baseRefName,state,isDraft"));
  const found = problems(checks, JSON.parse(gh("pr", "checks", number, "--json", "name,bucket")));
  if (pr.state !== "OPEN" || pr.isDraft) found.unshift(`the pull request is ${pr.isDraft ? "a draft" : pr.state.toLowerCase()}`);
  if (pr.baseRefName !== "main") found.unshift(`it merges into ${pr.baseRefName}, not main`);
  const behind = JSON.parse(gh("api", `repos/{owner}/{repo}/compare/main...${pr.headRefOid}`)).behind_by;
  if (behind > 0) found.push(`main has ${behind} newer commit(s): run "gh pr update-branch ${number}" and wait for the checks again`);

  if (found.length) {
    console.error(`Do not merge #${number}:`);
    for (const reason of found) console.error(`  - ${reason}`);
    process.exit(1);
  }
  console.log(`#${number} is ready: all ${checks.length} required checks passed or were not needed. Merge exactly this commit:`);
  console.log(`gh pr merge ${number} --squash --match-head-commit ${pr.headRefOid}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (e) {
    console.error(`merge-ready: ${e.message}`);
    process.exit(1);
  }
}
