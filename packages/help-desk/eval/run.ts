/**
 * The support chat's retrieval evaluation (ADR 0013, PRACTICES ML-1, ML-5).
 *
 *   npm run eval -w @ride/help-desk
 *
 * Runs in CI with no network and no credentials, against the seed articles
 * (src/seed-articles.ts) and the labelled questions (eval/questions.json). Each
 * question is asked as the audience it names, over only the articles that audience
 * sees, exactly as the API does. Reports, per split:
 *
 *  - top-1 accuracy: of the questions an article answers, the share the chat answered
 *    with that article;
 *  - wrong answers: of all questions, the share answered with a different article.
 *    The costliest mistake, because the person reads an approved text that is not
 *    about their question;
 *  - hand-over recall: of the questions no article answers, the share handed to a person;
 *  - hand-over rate: of all questions, the share handed to a person.
 *
 * MIN_CONFIDENCE is chosen on dev only; the sweep below shows what dev prefers. The
 * floors apply to test, which nothing was tuned on, and fail the build when missed.
 */
import { appendFileSync, readFileSync } from "node:fs";
import path from "node:path";
import { Bm25Retriever } from "../src/bm25";
import { decide, MIN_CONFIDENCE, type HelpDecision } from "../src/retriever";
import { SEED_ARTICLES, type SeedArticle } from "../src/seed-articles";
import { audiencesFor } from "../src/index";

/**
 * The build fails on test below these. A guard against regressions, not a quality bar:
 * set just under the first dev-tuned test result on 18 December 2026 (top-1 78.4%,
 * hand-over recall 88.9%, wrong answers 10.9%). The wrong-answer rate is higher than
 * the chat should have (docs/ai/support-chat.md); raise the floors as it improves,
 * never lower them to pass.
 */
export const FLOORS = { top1: 0.75, handoverRecall: 0.85, wrongAnswersMax: 0.12 };

type Audience = "CUSTOMER" | "OPERATOR";
interface Question {
  split: "dev" | "test";
  audience: Audience;
  q: string;
  expect: string;
}

const set = JSON.parse(readFileSync(path.join(__dirname, "questions.json"), "utf8")) as { questions: Question[] };
const slugs = new Set(SEED_ARTICLES.map((a) => a.slug));
for (const q of set.questions) {
  if (q.expect !== "HANDOVER" && !slugs.has(q.expect)) throw new Error(`Unknown article "${q.expect}" for "${q.q}"`);
}

const toDoc = (a: SeedArticle) => ({ id: a.slug, slug: a.slug, title: a.title, body: a.body, examples: a.examples });
const retrievers: Record<Audience, Bm25Retriever> = {
  CUSTOMER: new Bm25Retriever(SEED_ARTICLES.filter((a) => audiencesFor("CUSTOMER").includes(a.audience)).map(toDoc)),
  OPERATOR: new Bm25Retriever(SEED_ARTICLES.filter((a) => audiencesFor("DRIVER").includes(a.audience)).map(toDoc)),
};
for (const q of set.questions) {
  if (q.expect === "HANDOVER") continue;
  const visible = SEED_ARTICLES.find((a) => a.slug === q.expect);
  if (visible && !audiencesFor(q.audience === "CUSTOMER" ? "CUSTOMER" : "DRIVER").includes(visible.audience)) {
    throw new Error(`"${q.q}" expects ${q.expect}, which ${q.audience} cannot see`);
  }
}

interface Scored {
  question: Question;
  decision: HelpDecision;
  /** The top-ranked article whatever the threshold, for retrieval accuracy on its own. */
  top: string | null;
  correct: boolean;
}

async function score(questions: Question[], minConfidence: number): Promise<Scored[]> {
  const out: Scored[] = [];
  for (const question of questions) {
    const retriever = retrievers[question.audience];
    const decision = await decide(retriever, question.q, { minConfidence });
    const top = retriever.rankSync(question.q, 1)[0]?.doc.slug ?? null;
    const got = decision.kind === "answer" ? decision.doc.slug : "HANDOVER";
    out.push({ question, decision, top, correct: got === question.expect });
  }
  return out;
}

interface Metrics {
  n: number;
  answerable: number;
  unanswerable: number;
  top1: number;
  retrievalTop1: number;
  wrongAnswers: number;
  handoverRecall: number;
  handoverRate: number;
  decisionAccuracy: number;
  /** +1 for each right decision, -2 for each wrong answer: showing the wrong approved text costs twice a needless hand-over. */
  utility: number;
}

function metrics(rows: Scored[]): Metrics {
  const answerable = rows.filter((r) => r.question.expect !== "HANDOVER");
  const unanswerable = rows.filter((r) => r.question.expect === "HANDOVER");
  const answeredWith = (r: Scored) => (r.decision.kind === "answer" ? r.decision.doc.slug : null);
  const ratio = (a: number, b: number) => (b === 0 ? 0 : a / b);
  return {
    n: rows.length,
    answerable: answerable.length,
    unanswerable: unanswerable.length,
    top1: ratio(answerable.filter((r) => answeredWith(r) === r.question.expect).length, answerable.length),
    retrievalTop1: ratio(answerable.filter((r) => r.top === r.question.expect).length, answerable.length),
    wrongAnswers: ratio(rows.filter((r) => answeredWith(r) !== null && answeredWith(r) !== r.question.expect).length, rows.length),
    handoverRecall: ratio(unanswerable.filter((r) => r.decision.kind === "handover").length, unanswerable.length),
    handoverRate: ratio(rows.filter((r) => r.decision.kind === "handover").length, rows.length),
    decisionAccuracy: ratio(rows.filter((r) => r.correct).length, rows.length),
    utility:
      rows.filter((r) => r.correct).length -
      2 * rows.filter((r) => answeredWith(r) !== null && answeredWith(r) !== r.question.expect).length,
  };
}

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

async function main() {
  const dev = set.questions.filter((q) => q.split === "dev");
  const test = set.questions.filter((q) => q.split === "test");
  const lines: string[] = [];
  const out = (line = "") => lines.push(line);

  out("# Support chat retrieval evaluation (BM25 baseline)");
  out();
  out(
    `Articles: ${SEED_ARTICLES.length} (src/seed-articles.ts). Questions: ${dev.length} dev, ${test.length} test, ` +
      `${set.questions.filter((q) => q.expect === "HANDOVER").length} of them labelled HANDOVER. Written by the articles' author; see questions.json.`
  );
  out();

  // ── Threshold sweep on dev only ──
  out("## Threshold on dev");
  out();
  out("Chosen by utility on dev: +1 for each right decision, -2 for each wrong answer; on a tie, fewer wrong answers.");
  out();
  out("| MIN_CONFIDENCE | utility | decision accuracy | top-1 | wrong answers | hand-over recall | hand-over rate |");
  out("|---|---|---|---|---|---|---|");
  let best = { t: 0, m: null as Metrics | null };
  for (let t = 0.3; t <= 0.951; t += 0.05) {
    const m = metrics(await score(dev, t));
    const mark = Math.abs(t - MIN_CONFIDENCE) < 1e-9 ? " **(in use)**" : "";
    out(`| ${t.toFixed(2)}${mark} | ${m.utility} | ${pct(m.decisionAccuracy)} | ${pct(m.top1)} | ${pct(m.wrongAnswers)} | ${pct(m.handoverRecall)} | ${pct(m.handoverRate)} |`);
    if (!best.m || m.utility > best.m.utility || (m.utility === best.m.utility && m.wrongAnswers < best.m.wrongAnswers)) {
      best = { t, m };
    }
  }
  out();
  out(`Best on dev: ${best.t.toFixed(2)}. In use: ${MIN_CONFIDENCE.toFixed(2)}.`);
  out();

  // ── Scored at the threshold in use ──
  let failures = 0;
  out(`## Scored at MIN_CONFIDENCE = ${MIN_CONFIDENCE}`);
  out();
  out("| Split | n | top-1 | retrieval top-1 (no threshold) | wrong answers | hand-over recall | hand-over rate |");
  out("|---|---|---|---|---|---|---|");
  const rowsBySplit: Record<string, Scored[]> = {};
  for (const [name, qs] of [["dev", dev], ["test", test]] as const) {
    const rows = await score(qs, MIN_CONFIDENCE);
    rowsBySplit[name] = rows;
    const m = metrics(rows);
    out(`| ${name} | ${m.n} | ${pct(m.top1)} | ${pct(m.retrievalTop1)} | ${pct(m.wrongAnswers)} | ${pct(m.handoverRecall)} | ${pct(m.handoverRate)} |`);
  }
  out();

  const t = metrics(rowsBySplit.test);
  const checks: [string, boolean][] = [
    [`test top-1 ${pct(t.top1)} ≥ ${pct(FLOORS.top1)}`, t.top1 >= FLOORS.top1],
    [`test hand-over recall ${pct(t.handoverRecall)} ≥ ${pct(FLOORS.handoverRecall)}`, t.handoverRecall >= FLOORS.handoverRecall],
    [`test wrong answers ${pct(t.wrongAnswers)} ≤ ${pct(FLOORS.wrongAnswersMax)}`, t.wrongAnswers <= FLOORS.wrongAnswersMax],
  ];
  out("## Floors (test)");
  out();
  for (const [label, okay] of checks) {
    out(`- ${okay ? "PASS" : "FAIL"}: ${label}`);
    if (!okay) failures++;
  }
  out();

  out("## Misses");
  out();
  const misses = [...rowsBySplit.dev, ...rowsBySplit.test].filter((r) => !r.correct);
  if (misses.length === 0) out("None.");
  else {
    out("| Split | Audience | Question | Expected | Got | Confidence |");
    out("|---|---|---|---|---|---|");
    for (const r of misses) {
      const got = r.decision.kind === "answer" ? r.decision.doc.slug : `HANDOVER (${r.decision.reason})`;
      const conf = r.decision.kind === "answer" ? r.decision.confidence : (r.decision.best?.confidence ?? 0);
      out(`| ${r.question.split} | ${r.question.audience} | ${r.question.q.replace(/\|/g, "/")} | ${r.question.expect} | ${got} | ${conf.toFixed(2)} |`);
    }
  }
  out();
  out("The Vertex AI embedding retriever (src/vertex.ts) is CONFIGURED and not scored: there is no GCP project.");

  const text = lines.join("\n");
  console.log(text);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
  if (failures > 0) {
    console.error(`\n${failures} floor(s) missed.`);
    process.exit(1);
  }
}

void main();
