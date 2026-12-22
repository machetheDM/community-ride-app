#!/usr/bin/env node
/**
 * Dependency gate: fails on any high or critical npm advisory in runtime
 * dependencies, unless security/audit-exceptions.json accepts it with a reason and
 * an expiry date (PRACTICES ALL-4, DSO-2).
 *
 * Why an exception file rather than a plain `npm audit --audit-level=high`: an
 * advisory with no fix yet would turn the job red on every run, and a check that
 * is always red is ignored as surely as one that never runs. The file keeps the
 * gate blocking for anything new, makes every accepted risk visible in review,
 * and turns red again on the day an exception expires.
 *
 * It also fails when there is no audit to judge. With the registry unreachable npm
 * prints a JSON error object where the report belongs and exits 1, just as it does
 * for a finding. Until 22 December 2026 this script read that object as "nothing
 * found" and passed. Now only a complete report is judged: a live audit is tried
 * three times, then the gate fails, saying that nothing was checked.
 *
 * Tests: scripts/tests/audit-gate.test.mjs.
 *
 *   node scripts/audit-gate.mjs            uses `npm audit --omit=dev --json`
 *   node scripts/audit-gate.mjs report.json   reads a saved report instead
 */
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const BLOCKING = new Set(["high", "critical"]);

const RETRY_WAITS_MS = [2_000, 5_000];

const isObject = (value) => typeof value === "object" && value !== null && !Array.isArray(value);

/** Parses npm's output, and throws unless it is a complete audit report. */
function parseReport(text) {
  let report;
  try {
    report = JSON.parse(text);
  } catch {
    throw new Error(text.trim() ? "the output is not JSON" : "there was no output");
  }
  // JSON.stringify keeps npm's message on one line: a line break in it could
  // otherwise start a workflow command of its own in the CI log.
  if (isObject(report) && "error" in report) {
    throw new Error(`npm reported an error: ${JSON.stringify(report.message ?? report.error)}`);
  }
  if (!isObject(report?.vulnerabilities)) throw new Error("the report has no vulnerabilities object");
  const counts = report.metadata?.vulnerabilities;
  if (![...BLOCKING].every((severity) => Number.isInteger(counts?.[severity]))) {
    throw new Error("the report has no metadata.vulnerabilities counts");
  }
  return report;
}

function runNpmAudit() {
  try {
    // One fixed command string, no arguments from outside: npm is a .cmd shim on
    // Windows and needs a shell there, and Node warns (DEP0190) when an argument
    // array is joined into a shell command.
    return execSync("npm audit --omit=dev --json", { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  } catch (error) {
    // npm audit exits non-zero for a finding and for a failure alike, so the exit
    // code says nothing here: parseReport decides from what it printed.
    return error.stdout ?? "";
  }
}

async function loadReport() {
  const saved = process.argv[2];
  if (saved) return parseReport(readFileSync(saved, "utf8"));
  for (const wait of RETRY_WAITS_MS) {
    try {
      return parseReport(runNpmAudit());
    } catch (error) {
      console.error(`npm audit gave no report (${error.message}); trying again in ${wait / 1000} s`);
      await sleep(wait);
    }
  }
  return parseReport(runNpmAudit());
}

let report;
try {
  report = await loadReport();
} catch (error) {
  console.error(`::error::npm audit gave no report, so the audit could not run and nothing was checked: ${error.message}`);
  process.exit(1);
}
const { exceptions } = JSON.parse(readFileSync(path.join(root, "security", "audit-exceptions.json"), "utf8"));
const today = new Date().toISOString().slice(0, 10);
const byPackage = new Map(exceptions.map((e) => [e.package, e]));

const blocking = Object.entries(report.vulnerabilities).filter(([, v]) => BLOCKING.has(v.severity));
const failures = [];
const accepted = [];

for (const [name, vuln] of blocking) {
  const exception = byPackage.get(name);
  if (!exception) {
    failures.push(`${vuln.severity.toUpperCase()} ${name}: not in security/audit-exceptions.json`);
  } else if (exception.expires < today) {
    failures.push(`${vuln.severity.toUpperCase()} ${name}: exception expired on ${exception.expires} (${exception.fix})`);
  } else {
    accepted.push(`${vuln.severity} ${name} until ${exception.expires}: ${exception.fix}`);
  }
}

const flagged = new Set(blocking.map(([name]) => name));
const stale = exceptions.filter((e) => !flagged.has(e.package)).map((e) => e.package);

console.log(`npm audit (runtime dependencies): ${JSON.stringify(report.metadata.vulnerabilities)}`);
for (const line of accepted) console.log(`  accepted  ${line}`);
for (const name of stale) console.log(`  stale     ${name}: no longer flagged, remove its exception`);

if (failures.length) {
  for (const line of failures) console.error(`::error::${line}`);
  process.exit(1);
}
console.log(`Gate passed: ${accepted.length} accepted exception(s), nothing new.`);
