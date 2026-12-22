// node --test scripts/tests/ (CI's lint job). PRACTICES DSO-2: an audit that did not run must not pass.
//
// Every case runs the real script end to end, in a throwaway root with its own
// exceptions file, so nothing here depends on today's accepted advisories or their
// dates. The live path runs a stand-in `npm` from PATH: no test reaches the network.
import { after, describe, test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import path from "node:path";

const script = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../audit-gate.mjs");
const roots = [];
after(() => roots.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

const exception = (name, expires) => ({ package: name, severity: "high", reason: "test", fix: "a fixed release", expires });
const ACCEPTED = exception("accepted-pkg", "9999-12-31");
const EXPIRED = exception("expired-pkg", "2000-01-01");

/** A report in npm 10 and 11's shape, its counts taken from the advisories given. */
function auditReport(severities = {}) {
  const counts = { info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0 };
  const vulnerabilities = {};
  for (const [name, severity] of Object.entries(severities)) {
    vulnerabilities[name] = { name, severity, via: [], effects: [], range: "*", nodes: [], fixAvailable: false };
    counts[severity]++;
    counts.total++;
  }
  return { auditReportVersion: 2, vulnerabilities, metadata: { vulnerabilities: counts, dependencies: { prod: 1, total: 1 } } };
}

// What npm 11 printed on 22 December 2026 with the registry unreachable.
const UNREACHABLE = {
  message: "request to http://127.0.0.1:9/-/npm/v1/security/advisories/bulk failed, reason: connect ECONNREFUSED 127.0.0.1:9",
  error: { summary: "", detail: "" },
};

const asText = (output) => (typeof output === "string" ? output : JSON.stringify(output));

/** Runs the gate on a saved report, or, with `npm`, on what each `npm audit` prints in turn. */
async function runGate({ saved, npm, exceptions = [] }) {
  const root = mkdtempSync(path.join(tmpdir(), "audit-gate-"));
  roots.push(root);
  for (const dir of ["scripts", "security", "bin"]) mkdirSync(path.join(root, dir));
  copyFileSync(script, path.join(root, "scripts/audit-gate.mjs"));
  writeFileSync(path.join(root, "security/audit-exceptions.json"), JSON.stringify({ exceptions }));

  const args = [path.join(root, "scripts/audit-gate.mjs")];
  const env = { ...process.env };
  const calls = path.join(root, "bin/calls");
  if (npm) {
    writeFileSync(path.join(root, "bin/outputs.json"), JSON.stringify(npm.map(asText)));
    writeFileSync(
      path.join(root, "bin/fake-npm.mjs"),
      `import { appendFileSync, readFileSync } from "node:fs";
const calls = new URL("./calls", import.meta.url);
appendFileSync(calls, "x");
const outputs = JSON.parse(readFileSync(new URL("./outputs.json", import.meta.url), "utf8"));
process.stdout.write(outputs[Math.min(readFileSync(calls, "utf8").length, outputs.length) - 1]);
process.exitCode = 1; // npm audit exits 1 for a finding and for a failure alike
`
    );
    writeFileSync(path.join(root, "bin/npm"), '#!/bin/sh\nexec node "$(dirname "$0")/fake-npm.mjs"\n');
    chmodSync(path.join(root, "bin/npm"), 0o755);
    writeFileSync(path.join(root, "bin/npm.cmd"), '@node "%~dp0fake-npm.mjs"\r\n');
    const pathKey = Object.keys(env).find((k) => k.toUpperCase() === "PATH") ?? "PATH";
    env[pathKey] = path.join(root, "bin") + path.delimiter + env[pathKey];
  } else {
    writeFileSync(path.join(root, "report.json"), asText(saved));
    args.push(path.join(root, "report.json"));
  }

  const child = spawn(process.execPath, args, { cwd: root, env });
  let output = "";
  child.stdout.on("data", (chunk) => (output += chunk));
  child.stderr.on("data", (chunk) => (output += chunk));
  const code = await new Promise((resolve, reject) => child.on("error", reject).on("close", resolve));
  return { code, output, npmCalls: existsSync(calls) ? readFileSync(calls, "utf8").length : 0 };
}

function assertRefused({ code, output }) {
  assert.equal(code, 1, output);
  assert.match(output, /the audit could not run and nothing was checked/);
  assert.doesNotMatch(output, /Gate passed/);
  assert.doesNotMatch(output, /stale/, "a refused report says nothing about the exceptions");
}

describe("audit gate", { concurrency: true }, () => {
  const refused = {
    "npm's error object, registry unreachable": UNREACHABLE,
    "an error object with a code": { message: "audit endpoint returned an error", error: { code: "ENOTFOUND" } },
    "an error beside an otherwise complete report": { ...auditReport(), error: { code: "E500" } },
    "a report without metadata": { auditReportVersion: 2, vulnerabilities: {} },
    "a report whose metadata has no counts": { vulnerabilities: {}, metadata: { vulnerabilities: {} } },
    "a report without vulnerabilities": { metadata: auditReport().metadata },
    "a report whose vulnerabilities are a list": { ...auditReport(), vulnerabilities: [] },
    "an empty object": {},
    "JSON null": "null",
    "output that is not JSON": "<html><body>502 Bad Gateway</body></html>",
    "no output": "",
  };
  for (const [name, saved] of Object.entries(refused)) {
    test(`refuses ${name}`, async () => assertRefused(await runGate({ saved, exceptions: [ACCEPTED] })));
  }

  test("passes a real clean report, and names an exception it no longer needs", async () => {
    const { code, output } = await runGate({ saved: auditReport(), exceptions: [ACCEPTED] });
    assert.equal(code, 0, output);
    assert.match(output, /Gate passed: 0 accepted/);
    assert.match(output, /stale\s+accepted-pkg/);
  });

  test("passes moderate advisories: reported, not gated", async () => {
    const { code, output } = await runGate({ saved: auditReport({ "some-pkg": "moderate" }) });
    assert.equal(code, 0, output);
    assert.match(output, /"moderate":1/);
  });

  for (const severity of ["high", "critical"]) {
    test(`fails on a ${severity} advisory with no exception`, async () => {
      const { code, output } = await runGate({ saved: auditReport({ "new-pkg": severity }), exceptions: [ACCEPTED] });
      assert.equal(code, 1, output);
      assert.match(output, new RegExp(`::error::${severity.toUpperCase()} new-pkg: not in security/audit-exceptions.json`));
    });
  }

  test("passes an accepted exception before its expiry", async () => {
    const { code, output } = await runGate({ saved: auditReport({ "accepted-pkg": "high" }), exceptions: [ACCEPTED] });
    assert.equal(code, 0, output);
    assert.match(output, /Gate passed: 1 accepted/);
    assert.doesNotMatch(output, /stale/);
  });

  test("fails on an expired exception", async () => {
    const { code, output } = await runGate({ saved: auditReport({ "expired-pkg": "high" }), exceptions: [EXPIRED] });
    assert.equal(code, 1, output);
    assert.match(output, /HIGH expired-pkg: exception expired on 2000-01-01/);
  });

  test("live: reads the report npm prints as it exits 1, in one call", async () => {
    const { code, output, npmCalls } = await runGate({ npm: [auditReport({ "new-pkg": "high" })] });
    assert.equal(code, 1, output);
    assert.match(output, /HIGH new-pkg/);
    assert.equal(npmCalls, 1);
  });

  test("live: tries again after a failure, and judges the report it then gets", async () => {
    const { code, output, npmCalls } = await runGate({ npm: [UNREACHABLE, auditReport({ "new-pkg": "high" })] });
    assert.equal(code, 1, output);
    assert.match(output, /HIGH new-pkg/);
    assert.equal(npmCalls, 2);
  });

  test("live: fails when no attempt gets a report", async () => {
    const result = await runGate({ npm: [UNREACHABLE], exceptions: [ACCEPTED] });
    assertRefused(result);
    assert.equal(result.npmCalls, 3);
  });
});
