# 0013. The support chat shows only articles a person approved, word for word, or hands over to a person

- Status: Accepted
- Decided: 18 December 2026, for the owner's request for an in-app help chat.

## Context

The owner asked for a contact-support chat in both apps. AGENTS.md non-negotiable 4 says a person
approves everything a model produces before it is published. A chat that writes its own replies
publishes model text to every person who asks, one reply at a time, with nobody reading it first.

Most questions are about a handful of flows that are already written down in the code: booking,
cash, the 30% fee and the R500 owed limit, event seats and boarding codes, delivery codes,
reports, a lost phone, personal information. What a person needs is the right one of a few
dozen true answers, or a person.

## Decision

- **The chat never writes an answer.** It retrieves one `HelpArticle` an admin approved and shows
  its title and body exactly as stored, labelled "From our help articles". Otherwise it hands over.
- **Approval covers one version.** An article is `DRAFT` until an admin approves the version they
  read (`setArticleApproval`, conditional on `version`). Any edit puts it back to `DRAFT` and
  bumps the version. The API's database role can only `SELECT` articles (migration
  `9f_help_support`, ADR 0012), and the ask route reads `status = 'APPROVED'` for the caller's
  audience only (`apps/api/src/lib/support.ts`).
- **Retrieval is BM25 (WIRED)**, over each article's title, example questions and body
  (`packages/help-desk/src/bm25.ts`). Confidence is the share of the question's IDF weight the
  best article covers; below `MIN_CONFIDENCE` (0.35, chosen on dev questions only) the chat hands
  over. A question asking for a person hands over whatever matched.
- **Behind an interface.** `Retriever` lets a Vertex AI embedding retriever replace BM25
  (`src/vertex.ts`, CONFIGURED, never run: no GCP project). It has no default region (POPIA s72)
  and no default threshold: both come from a live evaluation.
- **Hand-over is the person's choice.** Questions are not stored. A ticket exists only when the
  person presses "Send to our team"; its messages are encrypted, the owner alone sees it in the
  app, and admins answer it on `/dashboard/support`, every view and reply audited.
- **Measured, with a floor in CI.** `npm run eval -w @ride/help-desk` scores 92 labelled questions
  split into dev and test, and fails the build below the floors on test.

## Alternatives considered

- **A model that writes its replies from retrieved articles (RAG).** Friendlier and handles
  phrasing BM25 misses. It is also exactly what non-negotiable 4 forbids: every reply would be
  model text nobody approved, and a retrieved article is not a guarantee the reply agrees with
  it. **This is the owner's decision, not an engineering one.** Building it needs the owner to
  change non-negotiable 4 for support replies, a new ADR, a grounding check (every sentence
  traceable to an approved article), an evaluation of faithfulness, and the POPIA s72 region
  decision. Not built.
- **Embeddings first.** Likely better on paraphrases, unmeasurable today (no GCP project), and a
  cost per question. Kept behind the same interface so the evaluation can compare them later.
- **A model that only picks among articles (a classifier).** Still model output, though only an
  id; worth a look once there are real questions to train or evaluate on.
- **No chat: a help page and a contact form.** Simpler. The chat's hand-over is that contact form,
  reached after the answer someone was most likely looking for.

## Consequences

- An answer can be the wrong approved article. Measured on 18 December 2026: 10.9% of test
  questions (5 of 46). Every answer offers "Talk to a person", and the emergency article carries
  10111. Threat model SC-5.
- Someone must write and approve articles, and read tickets. With no approved article, every
  question goes to a person.
- The seed marks its 19 articles APPROVED for the demo only. Before launch the owner reads and
  approves each one in the portal.

## How we know it holds

- `support.int.test.ts`: "never returns a DRAFT article, even to a question that is its own
  example", "stops returning an article the moment it goes back to draft", operators' articles
  to operators only, ticket ownership, encryption and audit rows.
- `help-retrieval.test.ts`: "never returns an article the retriever was not given", the threshold
  either side, hand-over on request.
- `db-roles.int.test.ts`: `ride_api` cannot approve or write an article.
- The evaluation in CI (`.github/workflows/ci.yml`, "Support chat evaluation").
