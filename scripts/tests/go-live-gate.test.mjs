// node --test scripts/tests/ (CI's lint job). The approval that replaces GitHub's reviewer button.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { decide } from "../go-live-gate.mjs";

const SHA = "a".repeat(40);
const OLDER = "b".repeat(40);
const ok = {
  event: "workflow_dispatch", ref: "refs/heads/main", action: "go live", confirm: "go live", commit: "", sha: SHA,
  actor: "owner", triggeringActor: "owner", owner: "owner",
};

test("the owner, on main, with the words typed, puts a version live", () => {
  assert.deepEqual(decide(ok), { action: "live", commit: SHA });
  assert.deepEqual(decide({ ...ok, confirm: " Go Live ", commit: OLDER }), { action: "live", commit: OLDER });
});

test("a push and a build run only ever build", () => {
  assert.deepEqual(decide({ ...ok, event: "push" }), { action: "build", commit: SHA });
  assert.deepEqual(decide({ ...ok, action: "build", actor: "someone" }), { action: "build", commit: SHA });
});

test("anything less is refused", () => {
  const refused = {
    "another person": { actor: "someone" },
    "another person re-running the owner's run": { triggeringActor: "someone" },
    "no owner known": { owner: "", actor: "", triggeringActor: "" },
    "nothing typed": { confirm: "" },
    "nothing given": { confirm: undefined },
    "other words typed": { confirm: "yes" },
    "another branch": { ref: "refs/heads/feature" },
    "a pull request": { event: "pull_request" },
    "a schedule": { event: "schedule" },
    "an unknown action": { action: "live" },
    "a short commit": { commit: "abc1234" },
    "shell in the commit": { commit: `${"a".repeat(38)};x` },
  };
  for (const [why, change] of Object.entries(refused)) {
    const result = decide({ ...ok, ...change });
    assert.ok(result.problem, why);
    assert.equal(result.action, undefined, why);
  }
});

test("the workflow's go-live job depends on this decision and on nothing looser", () => {
  const yaml = readFileSync(new URL("../../.github/workflows/deploy.yml", import.meta.url), "utf8").replaceAll("\r\n", "\n");
  const deploy = yaml.slice(yaml.indexOf("\n  deploy:\n"));
  assert.match(deploy, /\n    if: needs\.preflight\.outputs\.ready == 'true' && needs\.preflight\.outputs\.action == 'live'\n/);
  assert.match(deploy, /--certificate-github-workflow-sha "\$COMMIT"/);
  assert.match(yaml, /run: node scripts\/go-live-gate\.mjs\n/);
});
