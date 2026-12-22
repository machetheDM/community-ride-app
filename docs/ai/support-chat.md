# The support chat's retrieval: what it is and how well it works

Written 18 December 2026 with ADR 0013. Facts are tagged WIRED, CONFIGURED or PLANNED (PRACTICES ALL-1).

## What it does

The chat in both apps (`apps/*/app/help.tsx`) sends a question to `POST /api/support/ask`. The
API ranks the **approved** help articles for the caller's audience and either returns one article,
word for word, or hands over: the app then offers to send the question to our team as a ticket.
No model writes any text the person sees.

| Part | State | Evidence |
|---|---|---|
| BM25 retriever and threshold | WIRED | `packages/help-desk/src/bm25.ts`, `retriever.ts`; `apps/api/src/lib/support.ts` |
| Hand-over on "talk to a person" | WIRED | `asksForPerson` in `retriever.ts` |
| Vertex AI embedding retriever | CONFIGURED, never run (no region chosen) | `src/vertex.ts`, `HELP_RETRIEVER=vertex` |
| A model writing replies (RAG) | Not built: the owner's decision (ADR 0013) | — |

## Evaluation

`npm run eval -w @ride/help-desk`, in CI on every push. 19 articles (`src/seed-articles.ts`); 92
questions (`eval/questions.json`), 46 dev and 46 test, 18 labelled HANDOVER (asked for a person,
out of scope, or an injection attempt). Each question is asked as its audience, over the articles
that audience sees, as the API does.

**Method.** The threshold is chosen on dev only, by a stated utility: +1 for a right decision, -2
for a wrong answer, because showing the wrong approved text is worse than a needless hand-over.
Test is scored at that threshold.

**Results, 18 December 2026 (BM25, MIN_CONFIDENCE 0.35):**

| Split | top-1 | retrieval top-1, no threshold | wrong answers | hand-over recall | hand-over rate |
|---|---|---|---|---|---|
| dev | 89.2% | 97.3% | 0.0% | 100.0% | 28.3% |
| test | 78.4% | 89.2% | 10.9% | 88.9% | 26.1% |

**History, so nothing is hidden.** The first run used a guessed threshold of 0.6 and handed over
54% of test questions (test top-1 48.6%). Then a few low-information words ("need", "want", "now")
were added to the stop list and the threshold was chosen on dev. Those changes were made after the
first test run had been seen, so test is not perfectly untouched; no change was made after the
numbers above. Last, a unit test that every article answers its own example questions found
that "How do I get a taxi?" ranked the cancelling article first: the booking article hardly said
"ride". Its wording was fixed; test was unchanged by it, dev went from 86.5% to 89.2%.

**Floors (fail the build):** test top-1 ≥ 75%, hand-over recall ≥ 85%, wrong answers ≤ 12%. They
guard against regressions; they are not a quality bar.

## Known weaknesses

- **Wrong answers: 10.9% on test.** Questions whose words belong to a neighbouring article
  ("the operator asked a higher price for the seat" got the event-trips article, not counter
  offers). Every answer offers "Talk to a person". Threat model SC-5.
- **The questions were written by the articles' author.** They share wording habits, so real
  questions will score lower. Next: a set of questions from people who did not write the articles,
  or anonymised real ones (with consent) once there are users.
- **English only.** No question in Setswana, isiZulu or Sesotho is answered; they hand over.
- **Small set.** 46 test questions: one question is 2.2 points. Read the numbers as rough.

## Changing it

Changing an article, the tokenizer or the threshold changes the numbers: run the evaluation and
put its table in the pull request. Raise the floors as results improve; never lower them to pass.
