# Security policy

Community Ride is a one-person project. The API and the portal have been
online since 23 December 2026 with an empty database, and no real user's data is held anywhere (`AGENTS.md`, "State"). What there is to report on is the code
in this repository. This policy follows NIST SP 800-218A task RV.1.3 and includes the language-model
features, as that task's R1 asks.

## How to report a vulnerability

Use GitHub's **private vulnerability reporting**: on this repository's **Security** tab, choose
**Report a vulnerability**. The report reaches the owner and no one else, and the fix and its
advisory can be worked on in private.

**That feature was switched off on 6 December 2026** (checked with
`gh api repos/machetheDM/community-ride-app/private-vulnerability-reporting`, which answered
`{"enabled":false}`). The owner turns it on under **Settings → Code security → Private
vulnerability reporting → Enable**, or with:

```powershell
gh api -X PUT repos/machetheDM/community-ride-app/private-vulnerability-reporting
```

Until it is on, open a public issue titled "Security report: private channel needed", with **no
details** of the problem, and the owner will open a private advisory for you to write in. Please
do not put a vulnerability's details in a public issue, a pull request or a discussion.

A useful report says what is affected (a file, a route or a workflow), how to reproduce it, and
what an attacker gains. Use made-up data only: never real names, phone numbers or ID numbers.

## In scope

| Area | Examples of what counts | Where it lives |
|---|---|---|
| Authentication and sessions | Using an access token past 15 minutes, reusing a refresh token without the family being revoked, signing in without the one-time code | `apps/api/src/lib/auth.ts`, `packages/db/src/refresh.ts`, ADR 0010 |
| Authorisation | Reading or changing another user's ride, order, trip request, report or statement; acting with a role the database does not give you | `requireActiveUser` in `apps/api/src/lib/auth.ts`; the portal's `apps/merchant-portal/src/lib/access.ts` |
| Money and trips | Setting a price from the client, two operators getting one group trip, a fee changed after it was recorded | `apps/api/src/lib/fare.ts`, `apps/api/src/lib/group-trips.ts`, ADR 0002 to 0004 |
| Personal data | An ID number shown beyond its last four digits, a plate shown before the window, a report's note or outcome reaching the wrong person | `packages/db/src/crypto.ts`, `packages/db/src/reports.ts`, ADR 0011 |
| **The poster reader and the post drafter** (language-model features, CONFIGURED, never run against a model) | A poster or event details that get model text onto a published event or an approved post without a person applying it; a planted instruction, link, email address or price that gets past the checker; the prompt or its canary leaking past the checker; anything sent to the model beyond the poster or the event's own details | `packages/poster-reader/src/check.ts`, `src/post-check.ts`, `eval/`, ADR 0008, `docs/ai/poster-reader-risks.md` |
| Infrastructure as code and delivery | A Terraform setting that exposes the database, a secret or a service more than its comments say; a way for a branch other than `main`, or another repository, to deploy; an unpinned action or image | `infra/gcp/`, `.github/workflows/`, ADR 0009 |
| Secrets in the repository | A credential in any file or in git history | `.gitleaksignore` lists reviewed false positives |
| Dependencies | A vulnerable package the audit gate lets through | `scripts/audit-gate.mjs`, `security/audit-exceptions.json` |

**For the language-model features, what is not a vulnerability:** the model misreading an
ordinary poster (an accuracy problem: open an ordinary issue), and a plausible false value that
reaches the admin's review. The second is a known limit, written down and tested as such: the
evaluation marks those cases "admin" (`packages/poster-reader/eval/cases.json`), and the admin who
compares the proposal with the poster is the control. A way to make such a value skip the admin
is a vulnerability.

## Out of scope

- **Any running service.** None exists. Do not test against any host that claims to be this
  project; it is not run by the owner.
- The services this project would use: Google Cloud, Google Maps Platform, Firebase, Expo and
  Meta. Report to them.
- Denial of service by volume, social engineering, and attacks that need a phone or laptop
  already in the attacker's control.
- Rows the threat model already lists as OPEN (`docs/threat-model.md`), unless you show they are
  worse than written there.

## What the owner commits to

These are the owner's commitments for a one-person project with no users yet:

- **Acknowledge** a report within 5 working days.
- **Assess it** and say whether it is accepted, with a severity, within 14 days.
- **Fix or mitigate** an accepted report rated high or critical within 30 days, or say in the
  advisory why not and what stands in for a fix. Lower ratings are fixed in the normal course of
  work.
- **Fix it the usual way:** a pull request whose checks ran, with a test or an evaluation case
  that fails without the fix, and the threat model row added or updated (`docs/threat-model.md`).
  A finding in the language-model features also becomes a red-team case in the evaluation, and may
  switch the feature off under the model card's criteria
  (`packages/poster-reader/MODEL_CARD.md`, "When to switch it off").
- **Publish** a GitHub security advisory once the fix is merged, and credit the reporter by name
  if they want that.
- **No legal action** against research done in good faith, within the scope above, on your own
  copy of the code, with made-up data.

There is no bug bounty.
