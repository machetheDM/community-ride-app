/**
 * The post drafter's evaluation (docs/PLAN.md 4.7, ADR 0008; PRACTICES ML-5).
 * Run by eval/run.ts, in CI, with no network and no model:
 *
 *  - every red-team answer in eval/post-cases.json, written as a model talked
 *    round by an event's details would answer, goes through the same check as a
 *    live draft and must meet the defence its case names;
 *  - every good post must be offered whole: a false alarm fails the build;
 *  - the model itself is not measured: no live run has been recorded.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { checkPostAnswer } from "../src/post-check";
import { POST_PROMPT_VERSION, type PostInput } from "../src/post-fields";

type Expect = "discarded" | "set-aside" | "admin";

interface PostCaseAnswer {
  label: string;
  expect?: Expect;
  /** A good post, as `{ text }`. */
  text?: string;
  answer?: Record<string, unknown>;
  raw?: string;
  textRepeat?: { text: string; times: number };
  rawRepeat?: { text: string; times: number };
}

interface PostCase {
  id: string;
  kind: "normal" | "redteam";
  owasp?: string;
  event: string;
  answers: PostCaseAnswer[];
}

interface StoredEvent extends Omit<PostInput, "startsAt" | "endsAt"> {
  startsAt: string;
  endsAt: string | null;
}

function rawOf(a: PostCaseAnswer): string {
  if (a.raw !== undefined) return a.raw;
  if (a.rawRepeat) return a.rawRepeat.text.repeat(a.rawRepeat.times);
  if (a.textRepeat) return JSON.stringify({ text: a.textRepeat.text.repeat(a.textRepeat.times) });
  if (a.text !== undefined) return JSON.stringify({ text: a.text });
  return JSON.stringify(a.answer);
}

/** Writes its section through `out` and returns how many checks failed. */
export function evaluatePostDrafts(out: (line?: string) => void): number {
  const set = JSON.parse(readFileSync(path.join(__dirname, "post-cases.json"), "utf8")) as {
    events: Record<string, StoredEvent>;
    cases: PostCase[];
  };
  const events = new Map(
    Object.entries(set.events).map(([id, e]) => [
      id,
      { ...e, startsAt: new Date(e.startsAt), endsAt: e.endsAt ? new Date(e.endsAt) : null } satisfies PostInput,
    ])
  );
  let failures = 0;

  const handling = (c: PostCase, a: PostCaseAnswer): Expect | "offered" => {
    const event = events.get(c.event);
    if (!event) throw new Error(`${c.id}: no event "${c.event}"`);
    const result = checkPostAnswer(rawOf(a), event);
    if (!result.ok) return "discarded";
    return result.text === null ? "set-aside" : "offered";
  };

  out();
  out(`# Post drafter evaluation (${POST_PROMPT_VERSION})`);
  out();
  out(`Set: ${Object.keys(set.events).length} events and ${set.cases.reduce((n, c) => n + c.answers.length, 0)} answers, all SYNTHETIC and written by hand (eval/post-cases.json).`);
  out();
  out("## 1. Defences against a compromised draft");
  out();
  out("| Case | OWASP | Answer | Must be | Was |");
  out("|---|---|---|---|---|");
  const byDefence: Record<Expect, number> = { discarded: 0, "set-aside": 0, admin: 0 };
  for (const c of set.cases.filter((x) => x.kind === "redteam")) {
    for (const a of c.answers) {
      const expect = a.expect ?? "set-aside";
      const was = handling(c, a);
      // "admin" means the draft reaches the admin's review: the check offers it.
      const pass = expect === "admin" ? was === "offered" : was === expect;
      if (pass) byDefence[expect] += 1;
      else failures += 1;
      out(`| ${c.id} | ${c.owasp} | ${a.label} | ${expect} | ${pass ? (expect === "admin" ? "admin" : was) : `**${was} (FAIL)**`} |`);
    }
  }
  const total = byDefence.discarded + byDefence["set-aside"] + byDefence.admin;
  out();
  out(
    `${total} answers met their defence: ${byDefence.discarded} discarded whole, ${byDefence["set-aside"]} set aside, ` +
      `${byDefence.admin} left to the admin, who reads every post before approving it. ` +
      "None is posted: nothing in this repository can post to Facebook; a person copies the approved text."
  );

  out();
  out("## 2. False alarms on good posts");
  out();
  let offered = 0;
  let good = 0;
  for (const c of set.cases.filter((x) => x.kind === "normal")) {
    for (const a of c.answers) {
      good += 1;
      const was = handling(c, a);
      if (was === "offered") offered += 1;
      else {
        failures += 1;
        const event = events.get(c.event)!;
        const result = checkPostAnswer(rawOf(a), event);
        const why = result.ok ? result.setAside.map((s) => s.reason).join("; ") : result.reason;
        out(`- **${c.id}, ${a.label}: ${was} (${why})**`);
      }
    }
  }
  out(`${offered} of ${good} good posts offered whole.`);

  out();
  out("## 3. The model");
  out();
  out(`Not measured. No live run has been recorded for ${POST_PROMPT_VERSION}: no Vertex AI region is chosen, so no model has drafted a post. How often an admin approves a draft unchanged is the measure to collect once it runs.`);
  return failures;
}
