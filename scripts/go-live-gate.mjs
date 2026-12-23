#!/usr/bin/env node
/**
 * Decides whether a run of deploy.yml may put a version live (PRACTICES DSO-1, DSO-7).
 *
 * GitHub's "required reviewers" rule works only in public repositories on the Free, Pro and
 * Team plans, so a private repository would deploy without asking anyone. This replaces it:
 * building and going live are two runs, and the second needs the owner, on main, with the
 * words typed. It is as strong as the button was, and no stronger: whoever holds the owner's
 * GitHub sign-in can start either. No session starts it for the owner (AGENTS.md).
 *
 * It says no unless every rule holds, and prints `action=` and `commit=` for the workflow.
 */
import { appendFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const CONFIRMATION = "go live";

/** `{ action, commit }` for a run that may continue, or `{ problem }` with the reason it may not. */
export function decide({ event, ref, action, confirm, commit, sha, actor, triggeringActor, owner }) {
  if (ref !== "refs/heads/main") return { problem: `Deploys run from main only (got ${ref}).` };
  if (event === "push") return { action: "build", commit: sha };
  if (event !== "workflow_dispatch") return { problem: `A ${event} run never deploys.` };
  if (action === "build") return { action: "build", commit: sha };
  if (action !== "go live") return { problem: `Unknown action "${action}".` };

  if (!owner || actor !== owner || triggeringActor !== owner) {
    return { problem: "Only the repository's owner puts a version live." };
  }
  if ((confirm ?? "").trim().toLowerCase() !== CONFIRMATION) {
    return { problem: `Type "${CONFIRMATION}" in the confirmation box to put a version live.` };
  }
  const wanted = (commit ?? "").trim() || sha;
  if (!/^[0-9a-f]{40}$/.test(wanted ?? "")) return { problem: "The commit must be its full 40 characters, or empty for the newest on main." };
  return { action: "live", commit: wanted };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { EVENT, REF, ACTION, CONFIRM, COMMIT, SHA, ACTOR, TRIGGERING_ACTOR, OWNER, GITHUB_OUTPUT } = process.env;
  const result = decide({
    event: EVENT, ref: REF, action: ACTION, confirm: CONFIRM, commit: COMMIT, sha: SHA,
    actor: ACTOR, triggeringActor: TRIGGERING_ACTOR, owner: OWNER,
  });
  if (result.problem) {
    console.error(`::error title=Not going live::${result.problem}`);
    process.exit(1);
  }
  const lines = `action=${result.action}\ncommit=${result.commit}\n`;
  if (GITHUB_OUTPUT) appendFileSync(GITHUB_OUTPUT, lines);
  console.log(lines.trim());
}
