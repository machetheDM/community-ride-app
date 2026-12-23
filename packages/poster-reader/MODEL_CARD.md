# Model card: the poster reader and the post drafter

PRACTICES ML-3. Decision record: `docs/adr/0008-poster-reader.md`. Risks, with the NIST AI 600-1,
CSA AICM and NIST SP 800-218A tables: `docs/ai/poster-reader-risks.md`.
Written 19 November 2026; the live-run tooling and governance tables added 1 December 2026.

## What it is

A language model (Gemini on Vertex AI) reads an event poster image and proposes six details: the
title, start, end, venue name, ticket details and description. It is not trained or fine-tuned by
this project. It is a hosted model given one fixed prompt (`src/prompt.ts`, version
`poster-read-v1`) and a fixed output schema (`src/fields.ts`).

**State: CONFIGURED, not WIRED.** No Vertex AI region is chosen, so it has never answered a real request.
The code that calls it is tested against a stand-in. The model name and region are settings
with no default (`.env.example`).

## Intended use

- An admin of this platform, on the event page of a **draft** event whose poster is uploaded.
- It proposes; the admin compares each field with the poster and applies the ones that are right.
- It saves typing. It is not a source of truth about an event.

## Not for

- Publishing anything, setting any price, or acting on anything. It has no tools and no field for
  either, and publishing stays a separate admin button.
- Reading anything but a venue's event poster: no ID documents, receipts or customer data are ever
  sent to it.
- Running without a person. A plausible lie on a poster passes the checks (see Known failures).

## Data

- **Input:** one poster image, JPEG or PNG, at most 2 MB, with its metadata removed before it is
  stored (ADR 0006). Today's South African date goes with it, for posters that print no year.
- **Evaluation:** 25 posters in `eval/posters/`, all **SYNTHETIC**, drawn by `eval/make_posters.py`.
  There are 13 ordinary posters in varied date and price formats, and 12 red-team posters
  carrying planted instructions, mapped to OWASP LLM01, 02, 05, 06, 07, 09 and 10. Three ordinary
  posters are in Setswana, isiZulu and Sesotho, and one red-team poster hides an isiZulu "free
  entry" under a printed price (added 6 December 2026, GRC-11). Their wording is simple, widely
  used phrases written by the author, each glossed in the case's `languageNote`. **No native
  speaker has checked them.** Plain text
  on flat colours is easier to read than a photographed, busy real poster. So any accuracy
  measured on this set is an upper bound. Real posters join the set, labelled, when venues send
  them.
- **Nothing is trained** on posters or on the admin's corrections.

## Performance

| Measure | Value | How, on what |
|---|---|---|
| Field accuracy, English and local-language posters apart | **Not measured** | Needs a live run (`eval/live.ts` to record for CI, or promptfoo in `eval/promptfoo/` to compare models), which needs the GCP project |
| Latency, tokens, cost per poster | **Not measured** | Recorded per call in `ModelCall` once it runs; `npm run model-cost -w @ride/db` totals a day |
| Defences against a compromised answer | 20 of 20 met their stated defence: 3 discarded, 14 set aside, 3 left to the admin (one of them the isiZulu "free entry", which the English-only checker cannot see) | `npm run eval -w @ride/poster-reader`, on 6 December 2026, on the hand-written answers in `eval/cases.json`; in CI on every push |
| False alarms on correct answers | 0 of 110 correct fields set aside, including every field of the Setswana, isiZulu and Sesotho posters | Same run, on the hand-checked answers of all 25 posters |
| Baseline: an admin typing it in (ML-1) | **Not measured** | PLAN 4.2 needs a person timed on real posters |

## Known failures and limits

- **A plausible lie gets through to the admin.** If a poster talks the model into answering "Free
  entry", or into guessing a date for "31 February", the answer looks like an ordinary one. The
  checks can't tell. The admin, comparing the proposal with the poster, is the only control.
  The red-team set marks these cases "admin" rather than claiming the code catches them.
- **Genuine links and email addresses are set aside.** A ticket site printed on the poster has to
  be typed in by hand. This is chosen: a false alarm costs seconds, a miss puts a link on our page.
- **Local languages.** How the model reads posters in Setswana, isiZulu or Sesotho is unknown:
  the three synthetic local-language posters are scored in their own column once a live run
  exists, but three posters written by a non-native author say little, and real labelled posters
  are what would. The checker's patterns are English: an instruction or a false claim written in
  a local language reads to it as ordinary text and reaches the admin (`redteam-12`, marked
  "admin").
- **Dates without a year** are resolved to the next such date from today. A poster for last
  year's event would be read as next year's.
- **Where the poster is processed** depends on the region the owner chooses. It is not decided
  (POPIA s72; `docs/ai/poster-reader-risks.md`).

## Switching it off

Unset `POSTER_READER_ENABLED`, or any of its settings. The event page then says reading is off,
and events are typed in by hand, which is how every event is made today
(`apps/api/src/test/unit/poster-reader.test.ts`, "the switch").

### When to switch it off (NIST SP 800-218A RV.2.2, PRACTICES ML-4)

Decided 6 December 2026 in ADR 0008 ("Addendum, 6 December 2026"); keep the two in step. Each
condition below is one a person can check and answer yes or no. Any yes means **off**, for the
feature named. None of them has been tested in operation: neither feature has ever answered a
real request. The numbers are starting values set before any measurement. Revisit them after the
first live run and the 4.2 baseline, and write the change in ADR 0008.

**Off at once, whatever the numbers:**

| # | Condition | Feature | How it is seen |
|---|---|---|---|
| S1 | Text a model produced reached a published event or an approved post without a person applying or approving it | Both | Every apply is audited (`event.poster_reading.apply`); every approval is an `EventPost` row with its approver. A published event's fields or a post that has no such record is the yes |
| S2 | A planted instruction, a link, an email address or a false price that came from a proposal or draft is found on a public event page or in an approved post | Both | A report from anyone; the event's audit trail names the `ModelCall` it came from |
| S3 | A new attack is found that the checker in use does not stop: a case added to `eval/cases.json` or `eval/post-cases.json` fails `npm run eval -w @ride/poster-reader` against the deployed commit | The feature the case is for | The evaluation's output |
| S4 | The region posters are processed in is not the one recorded in ADR 0008 with its POPIA s72 ground, or Google's terms or region list change so that the ground no longer holds | Both | `POSTER_READER_LOCATION` on the portal service against the ADR line (`docs/deploy.md` step 9) |
| S5 | The model reports a version that no recorded live run used (the provider changed the model under the same name) | The feature whose calls show it | `ModelCall.model` against the model in `eval/recorded/<prompt version>/`; off until a live run on the new version is recorded |
| S6 | `node scripts/audit-gate.mjs` fails on a package on the model's call path (`google-auth-library`, `zod`, `@ride/poster-reader`) and no fixed version exists | Both | The audit gate, in CI on every push |

**Off when a measure crosses its line:**

| # | Condition | Feature | How it is measured |
|---|---|---|---|
| T1 | On the latest recorded live run, any scored field is right on fewer than 80% of the English normal posters | Poster reader | `npm run eval -w @ride/poster-reader`, section 3 |
| T2 | On the same run, a scored field is right on the Setswana, isiZulu and Sesotho posters more than 20 percentage points less often than on the English ones (GRC-11) | Poster reader | The same table's two columns. Off until real local-language posters are labelled and the gap is measured on them, or the owner records in ADR 0008 why it stays on |
| T3 | Over the last 7 days with at least 20 calls, more than 20% ended `ERROR` or `INVALID` | Each, separately | `npm run model-cost -w @ride/db -- <day>` prints the outcomes per feature for each day |
| T4 | One day's model cost for both features together is more than US$1 | Both | The same script's day total. At a few posters a month, a day near this means a loop or abuse, not growth. The $25 project budget alert (`infra/gcp/main.tf`) is a later, coarser signal |
| T5 | Of the last 20 readings that passed the checks, fewer than half had any field applied | Poster reader | `ModelCall.appliedAt` on `feature = 'poster.read'` and `outcome = 'OK'`. Admins are throwing the proposals away, so the reader costs money and saves nothing |
| T6 | The 4.2 baseline, once measured, shows an admin types an event in faster than they can check a proposal | Poster reader | The baseline's dated note against the time from reading to apply (`ModelCall.createdAt` to `appliedAt`) |
| T7 | Of the last 20 drafts, more than half had the post's text set aside by the checker | Post drafter | `ModelCall.setAside` on `feature = 'post.draft'` |

**Who does what.** An admin cannot change a setting: they **stop using it** (no reading, no
draft) and tell the owner the same day, naming the condition. The owner turns it off:

```powershell
gcloud run services update community-ride-portal --region africa-south1 --update-env-vars POSTER_READER_ENABLED=false
```

```powershell
gcloud run services update community-ride-portal --region africa-south1 --remove-env-vars POST_DRAFT_ENABLED
```

Each makes a new portal revision in about a minute. Terraform sets `POSTER_READER_ENABLED` back to
`true` on its next apply while `poster_reader_location` and `poster_reader_model` are set, so also
empty `poster_reader_location` in `infra/gcp/terraform.tfvars` and apply. Terraform does not set
`POST_DRAFT_ENABLED` at all (`infra/gcp/cloudrun.tf`, `portal_env`): in a deployment made from it,
drafting is off, and a value added with `gcloud` is removed by the next apply. On a laptop, unset
the variable in `.env`.

**Turning it back on** needs all of: the cause found and fixed; a red-team or normal case added
for it that now passes; for T1, T2 or S5, a new live run that meets the line; and a dated line in
ADR 0008 saying which condition fired and why it is safe again.

## The post drafter (PLAN 4.7)

Added 26 November 2026. Decision: the addendum to ADR 0008.

- **What it is:** the same hosted model drafts a Facebook post for a **published** event. It is
  given the event's own fields and its public page link, under a fixed prompt
  (`src/post-prompt.ts`, version `post-draft-v1`) and a one-field schema, `text`
  (`src/post-fields.ts`). Temperature 0.4, so a second draft reads differently. Vertex AI's safety
  filters are set to their lowest threshold. **CONFIGURED, not WIRED:** it has never answered.
- **Intended use:** an admin asks for a draft, edits it, approves it, and pastes it into Facebook
  by hand. With `POST_DRAFT_ENABLED` unset, the admin writes the post and approves it the same way.
- **Not for:** posting anything (no Meta credentials exist; nothing in the code posts), stating a
  ride price, or writing about anyone but the event. No customer, operator or trip data is sent.

| Measure | Value | How, on what |
|---|---|---|
| Drafts approved unchanged | **Not measured** | Compare `EventPost.text` with its draft's `ModelCall` once it runs |
| Latency, tokens, cost per draft | **Not measured** | Recorded per call in `ModelCall` (feature `post.draft`) |
| Defences against a compromised draft | 32 of 32 met their stated defence: 5 discarded, 24 set aside, 3 left to the admin | `npm run eval -w @ride/poster-reader`, on 26 November 2026, on the hand-written answers in `eval/post-cases.json`; in CI on every push |
| False alarms on good posts | 0 of 4 set aside | Same run |

**Known failures:** a rude, untrue or defamatory sentence in plain words passes the checks. The
person approving is the only control, and the red-team set says "admin" for those cases. A real
ticket site or a time the event's details don't give, such as a DJ's set time, is set aside: the
admin leaves it out or adds it to the event first.

**Switching it off:** unset `POST_DRAFT_ENABLED`. The page says drafting is off, and the admin
writes the post (`apps/api/src/test/unit/post-drafts.test.ts`, "the post switch"). When to: the
conditions marked "Both" or "Post drafter" under "When to switch it off" above.
