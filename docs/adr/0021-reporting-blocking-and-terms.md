# 0021. Reporting and blocking wherever people write to each other, and terms accepted first

- Status: **Accepted**, 23 December 2026. The owner answered "Yes, all four" to the decisions below. Built the
  same day; live since 26 December 2026, not seen on a phone. Screenshots: `docs/ui/ugc/README.md`.
- Still open: who reads the reports and how fast, and the words of the terms, which stay a draft until the
  owner and an attorney approve them.
- Written for the messages blocker in `docs/store-release.md`.

## Four decisions the owner made

| # | Question | Decision |
|---|---|---|
| 1 | When a customer reports a pharmacist's message, may our team read it? | **Only if the customer ticks "Send this message to our team"**, off by default. It is their own health information, so it is theirs to share. The pharmacist never gets this tick. This changed a rule in `AGENTS.md`: before, only the customer and the pharmacy could read these messages. |
| 2 | May the pharmacist block a customer? | **No. They can report, and decline an order.** There is one partner pharmacy, so a block would cut a person off from medicine in our app. Our team decides that, after a report. |
| 3 | What can our team do about a reported customer or Errand Agent? | **The same hold we have for drivers and riders**, set by an admin. Before this, the portal could not hold or suspend a customer at all, and refused to hold an Errand Agent. A held customer cannot start a new ride, order, trip, list or pharmacy order. |
| 4 | When do people accept the terms? | **Once, straight after signing in**, in both apps, and again when the terms change. The pharmacist accepts in the portal before their first reply. |

The owner also names who reads reports and how fast. Google asks for "timely" and gives no number.
Proposed: threats the same day, everything else within two days. The apps will not promise a time.

## What Google asks, and what is our reading

Read on 23 December 2026: the [policy](https://support.google.com/googleplay/android-developer/answer/9876937)
and Google's [explanation](https://support.google.com/googleplay/android-developer/answer/12923286).

| Google's text (in our words) | Our reading |
|---|---|
| Content people add that at least some other users can see is "user generated content" | A message to a pharmacist, an agent's question and a note to a rider count. **Google does not mention a customer writing to a business**, either way |
| People accept terms before they create any. The step cannot be skipped, and the terms are separate from the privacy policy | One screen after sign-in, before anything can be typed |
| The terms define and forbid objectionable content and behaviour | A section in the terms |
| An in-app way to report content and people, and action where needed, in good time | Report on every job where one person can write to another, and the hold in decision 3 |
| One-to-one features such as direct messages need a way to block people | Block on every such job. The policy names only blocking here; the explanation asks for both, so we build both |
| Report and block should be easy to find and clearly labelled. Google recommends keeping them apart | Two separate buttons, "Report" and "Block" |

## Where people write

| Text | Written by | Read by | Report before | Now |
|---|---|---|---|---|
| Pharmacy conversation | Customer, pharmacist | Each other | None | Report and Block; Report only for the pharmacist |
| Shopping list, substitute question and answer | Customer, Errand Agent | Each other | None | Report and Block, both sides |
| Note for the rider or the shop, or a reason for cancelling or not delivering | Customer, shop, rider | Each other | None | Report on the order, both apps; Block for the customer and the rider |
| Pickup note | Customer | Driver | Yes | Block added, both sides |
| Event trips | Nobody writes | | Yes | No change |

Left out: help chat goes only to our team, and an admin approves every product photo before anyone sees it.

## Reporting

- **One system.** `TripReport`, its screen, its limits (5 a day, within 30 days) and `/dashboard/reports`
  grow to cover errands and store orders. No second table.
- **The server decides who is reported.** The app sends the job and "the agent", "the pharmacy", "the shop"
  or "the rider", never a person's id. One report per person per job.
- **A new reason, "Offensive or unwanted message".** A report can point at one message or question. For a
  list or a note, the server keeps an encrypted copy, because the next question overwrites the last one.
  For a pharmacy message, decision 1 applies. Without the tick our team sees who wrote it and when, never the words.
- **The pharmacist's report** asks for no medicine names, and never carries the customer's words.
- **Filing never pauses or blocks anyone** (ADR 0011). The reporter sees "received" or "reviewed" only.

## Blocking

A block is between two people who had a job together. It is private: the other person is never told.
It can be undone in Profile, under "Blocked people". It never counts against anyone.

| Who is blocked | Later | On a job already under way |
|---|---|---|
| Rider, driver or Errand Agent, by a customer (or the reverse) | They are not offered each other's jobs again. An attempt gets the ordinary "already taken" answer | The job goes on by its buttons, so nobody's money or goods are stranded. Typed questions and answers stop, and neither app gets the other's number. An open question returns to "found or not found". The note for the door stays, because the rider needs it |
| The pharmacy, by a customer | No new pharmacy order until they unblock | Messages and calls stop both ways. Price, deposit, sealing and delivery go on. If the pharmacist must speak to them first, they can only decline |

Before the press, the screen says what will happen. For the pharmacy: "This is our only partner pharmacy.
While it is blocked you cannot send it an order." For others: "You may wait longer for the next one."

**Event trips are not matched by blocks.** Several passengers share one trip, so one person could book a
seat and block a rival operator off the whole trip. That is the switch ADR 0011 refused. Nobody writes there,
and a passenger can cancel their seat until the trip leaves.

## Terms

- `/terms`, beside `/privacy`, in plain English, marked **Draft** until the owner and an attorney approve the
  words. No company form or registration number. It covers what Kasi Move is, who does the work, money (paid
  straight to the person who does the job), what nobody may write or do, reports, blocks and holds, medicine
  and advice, being 18 or over, and leaving.
- The screen after sign-in has an empty tick box, links to the terms and the privacy policy, and "Sign out"
  for someone who does not agree. Deleting an account stays possible without agreeing.
- **The server enforces it.** A request that starts a job or sends text is refused until the current version
  is accepted. Steps of a running job (cancel, delivered, the code) never are, so new terms strand nobody.
- **The record** is one row per person and version in `TermsAcceptance`: which version, when, and from which
  app. It is only ever added to. The words of each version stay in git. Approved words get a new version, so everyone accepts them.

## Database

One migration, `9q_reports_blocks_terms` (`9p` is taken by pull request 101).

| Change | `ride_api` | `ride_portal` |
|---|---|---|
| `TripReport`: errand, order and the encrypted copy | As now | As now, and may file the pharmacist's report |
| `UserBlock`: ended by a date, never deleted by an app role | Read, add, end | Read: a reply to someone who blocked is refused |
| `TermsAcceptance` | Read, add | Read, add |

Deleting an account (ADR 0019) also erases that person's blocks and, on a pharmacy report they filed, their
words and the copied message. The reason and the outcome stay. The acceptance stays as a date and a
version, with no name (*proposed*, like the rest of ADR 0019's table).

## Threat-model pass

These rows are in `docs/threat-model.md`, section 6f, each with its test.

| ID | What could go wrong | Answer |
|---|---|---|
| MS-1 | **A report leaks medicine information** to an admin, a log or the audit trail | Copied only with the customer's tick, encrypted; the audit row holds ids and the reason, never words. Residual: someone types a medicine in their own words, which are encrypted too |
| MS-2 | **Somebody reports or blocks a stranger**, or uses the answers to learn who was on a job | The person comes from the job, read from the database. Anyone else gets the 404 of a missing job, audited |
| MS-3 | **Blocks are used to take a rival off the road** | A block affects only jobs between those two people. Event trips ignore it. No count is shown or acted on |
| MS-4 | **The blocked person finds out**, and retaliates | Same answer as a job someone else took; no push; no field in any view. Residual: a pharmacist or agent on a running job sees that messages are closed on it, with no reason given, and may guess |
| MS-5 | **A block is got around** by calling the API directly, or by accepting at the same moment | Checked again inside the accept, not only in the list. If both land together, the running-job rules apply. Residual: a new account with a new number |
| MS-6 | **A block or new terms strand a job**: a deposit is paid and nobody can go on | Buttons, the door code and cancelling never depend on either |
| MS-7 | **Reports are used to silence a customer** | Only an admin's hold does that, with a reason and an audit row, never on a report they filed or one about them |
| MS-8 | **Someone denies accepting the terms**, or a request skips the screen | The server refuses without the row; nobody can change or delete one |

## Alternatives considered

- **A block that ends the running job.** Rejected: goods may be bought and a deposit paid.
- **Always send our team the reported message.** Easier to judge, but it opens health data by default.
- **"By continuing you agree".** Rejected: Google asks for consent that cannot be skipped, and a tick leaves better evidence.
- **Do nothing, because a pharmacy is a business.** Possible under Google's silence, but a refusal would
  hold up the release, and Errand Agents and riders are people either way.

## Not covered

No filter reads messages for bad words: no model answers or reads anything in R9 or R10 (ADR 0017).
