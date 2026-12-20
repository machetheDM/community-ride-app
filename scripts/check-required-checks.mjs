#!/usr/bin/env node
/**
 * Fails when a check that `main`'s branch protection requires no longer matches
 * a job in the workflows (docs/architecture/gaps.md item 16, PRACTICES DSO-1).
 *
 * GitHub matches required checks by job name. Rename a job in ci.yml or
 * security.yml, or change a matrix entry of "Images build", and every pull
 * request waits for a check that never reports, with nothing in the repository
 * saying why. This compares the recorded protection
 * (docs/security/branch-protection.json, the output of
 * `gh api repos/machetheDM/community-ride-app/branches/main/protection`) with
 * the names the workflows produce, and fails on any required name they do not.
 *
 * No dependencies: the parser reads the subset of YAML these workflows use
 * (a job's `name:`, and a matrix of `include:` entries or plain lists), and
 * throws on any other matrix shape rather than guessing a name.
 *
 * Usage: node scripts/check-required-checks.mjs [record.json] [workflow.yml ...]
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const unquote = (value) => {
  const v = value.trim();
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) return v.slice(1, -1);
  return v;
};

const indentOf = (line) => line.length - line.trimStart().length;
const isBlankOrComment = (line) => line.trim() === "" || line.trim().startsWith("#");

/** Every combination of the matrix's plain axes, then its include entries. */
function matrixCombinations(lines, jobId) {
  const axes = [];
  const include = [];
  let i = 0;
  const baseIndent = lines.length ? indentOf(lines.find((l) => !isBlankOrComment(l)) ?? "") : 0;
  while (i < lines.length) {
    const line = lines[i];
    if (isBlankOrComment(line)) {
      i++;
      continue;
    }
    if (indentOf(line) !== baseIndent) throw new Error(`job ${jobId}: cannot read the matrix line "${line.trim()}"`);
    const key = line.trim().match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!key) throw new Error(`job ${jobId}: cannot read the matrix line "${line.trim()}"`);
    const [, name, rest] = key;
    if (name === "exclude") throw new Error(`job ${jobId}: matrix exclude is not supported; extend this script`);
    if (name === "include") {
      i++;
      let entry = null;
      while (i < lines.length && (isBlankOrComment(lines[i]) || indentOf(lines[i]) > baseIndent)) {
        const t = lines[i].trim();
        if (!isBlankOrComment(lines[i])) {
          const item = t.match(/^(-\s+)?([A-Za-z0-9_-]+):\s*(.+)$/);
          if (!item) throw new Error(`job ${jobId}: cannot read the include line "${t}"`);
          if (item[1]) {
            entry = [];
            include.push(entry);
          }
          if (!entry) throw new Error(`job ${jobId}: an include value comes before any entry`);
          entry.push(unquote(item[3]));
        }
        i++;
      }
      continue;
    }
    if (rest.startsWith("[") && rest.endsWith("]")) {
      axes.push(rest.slice(1, -1).split(",").map(unquote).filter(Boolean));
      i++;
      continue;
    }
    if (rest === "") {
      const values = [];
      i++;
      while (i < lines.length && (isBlankOrComment(lines[i]) || indentOf(lines[i]) > baseIndent)) {
        const t = lines[i].trim();
        if (!isBlankOrComment(lines[i])) {
          if (!t.startsWith("- ")) throw new Error(`job ${jobId}: cannot read the matrix value "${t}"`);
          values.push(unquote(t.slice(2)));
        }
        i++;
      }
      axes.push(values);
      continue;
    }
    throw new Error(`job ${jobId}: matrix "${name}" is an expression or scalar; extend this script`);
  }
  if (axes.length && include.length) throw new Error(`job ${jobId}: a matrix with both axes and include is not supported`);
  if (include.length) return include;
  return axes.reduce((combos, values) => combos.flatMap((c) => values.map((v) => [...c, v])), [[]]);
}

/** The check names a workflow's jobs report, as GitHub shows them. */
export function jobCheckNames(yamlText) {
  const lines = yamlText.replace(/\r\n/g, "\n").split("\n");
  const jobsAt = lines.findIndex((l) => /^jobs:\s*$/.test(l));
  if (jobsAt < 0) return [];
  const names = [];
  let i = jobsAt + 1;
  while (i < lines.length) {
    const line = lines[i];
    if (!isBlankOrComment(line) && indentOf(line) === 0) break;
    const job = line.match(/^ {2}([A-Za-z0-9_-]+):\s*$/);
    if (!job) {
      i++;
      continue;
    }
    const jobId = job[1];
    const body = [];
    i++;
    while (i < lines.length && (isBlankOrComment(lines[i]) || indentOf(lines[i]) > 2)) body.push(lines[i++]);

    const nameLine = body.find((l) => /^ {4}name:\s*/.test(l));
    const name = nameLine ? unquote(nameLine.replace(/^ {4}name:\s*/, "")) : jobId;

    const matrixAt = body.findIndex((l) => /^\s+matrix:\s*$/.test(l));
    if (matrixAt < 0) {
      names.push(name);
      continue;
    }
    if (name.includes("${{")) throw new Error(`job ${jobId}: a name built from an expression is not supported; extend this script`);
    const matrixIndent = indentOf(body[matrixAt]);
    const matrixLines = [];
    for (let j = matrixAt + 1; j < body.length && (isBlankOrComment(body[j]) || indentOf(body[j]) > matrixIndent); j++) {
      matrixLines.push(body[j]);
    }
    for (const combo of matrixCombinations(matrixLines, jobId)) {
      names.push(combo.length ? `${name} (${combo.join(", ")})` : name);
    }
  }
  return names;
}

/** Required checks (from the recorded protection) that no workflow job reports. */
export function missingRequiredChecks(record, workflowTexts) {
  const required = record?.response?.required_status_checks?.contexts;
  if (!Array.isArray(required) || required.length === 0) {
    throw new Error("the record has no response.required_status_checks.contexts");
  }
  const reported = new Set(workflowTexts.flatMap(jobCheckNames));
  return required.filter((name) => !reported.has(name));
}

function main(argv) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const recordPath = argv[0] ?? path.join(root, "docs/security/branch-protection.json");
  const workflows = argv.length > 1 ? argv.slice(1) : [".github/workflows/ci.yml", ".github/workflows/security.yml"].map((p) => path.join(root, p));

  const record = JSON.parse(readFileSync(recordPath, "utf8"));
  const missing = missingRequiredChecks(record, workflows.map((p) => readFileSync(p, "utf8")));
  const total = record.response.required_status_checks.contexts.length;
  if (missing.length) {
    console.error(`main requires ${missing.length} check(s) that no job in the workflows reports:`);
    for (const name of missing) console.error(`  - ${name}`);
    console.error(
      "Rename the job back, or change the branch protection and record it again " +
        "(docs/security/branch-protection.md) in the same pull request."
    );
    process.exit(1);
  }
  console.log(`All ${total} required checks on main match a workflow job (record of ${record.recorded}).`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main(process.argv.slice(2));
  } catch (e) {
    console.error(`check-required-checks: ${e.message}`);
    process.exit(1);
  }
}
