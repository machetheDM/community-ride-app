# 0020. The repository goes private before the first real customers, with a separate showcase

- Status: Accepted. Carried out on 23 December 2026: the owner made the repository private.
- Decided: 23 December 2026, by the owner. Replaces the plan of 19 December 2026 to move to
  `machetheDM/community-ride-platform` at about 99% complete.

## Context

This repository was public because it is also shown to employers. Since 23 December 2026 the API and
the portal are online, and the same repository lists how the live system is defended and what is still
open (`docs/threat-model.md`, `docs/architecture/gaps.md`). That matters most once it holds real
people's details. The owner needs both: a live app on Google Play, and something to show employers.

## Decision

1. **This repository becomes private** before the first real store, driver or customer is added. It
   keeps its id, so the Google sign-in for deploys (`infra/gcp/iam.tf`, bound to the repository's name
   and numeric ids), the pull requests and the history stay as they are.
2. **The showcase is a separate public repository**, made later from a cleaned copy with a fresh
   history: its own name and look, invented data, no threat model, gap list, project id, live address
   or Terraform values, and never connected to the live system. It says plainly that it is a
   demonstration of a private product (ALL-1).
3. **Security does not rest on hiding the code.** This code has been public, so an old copy may exist.
   Every open row that matters to a customer is closed before the first one arrives.

## What stops working, and what replaces it

| On a private repository, on the owner's plan | Replaced by |
|---|---|
| The `production` environment's required reviewer (GitHub offers it in public repositories only, below Enterprise) | Two runs of `deploy.yml`: build, then "go live", which `scripts/go-live-gate.mjs` allows only to the owner, on `main`, with the words typed; images must be signed for that commit |
| CodeQL | Semgrep, in `security.yml` |
| Required checks on `main` (AGENTS.md, 19 December 2026) | `scripts/merge-ready.mjs`, run before each merge: a habit, not a lock |
| Free Actions minutes | $12 of use a month, about 2,000 minutes. Notes skip the tests, and images are rebuilt only when something that shapes them changes (`scripts/ci-scope.mjs`) |

## Alternatives considered

- **Move to `community-ride-platform`.** Clean, but this one would stay public with the gaps in it, and
  the Google sign-in, variables and open branches would all have to move. What becomes of that
  repository is the owner's to decide.
- **Stay public and move only the security documents out.** They stay in the history, and the code
  still shows how the live system works.
- **GitHub Pro.** Adds minutes, but not the reviewer rule for private repositories.

## Consequences

- Employers no longer see this repository's history. The showcase and a guided look replace it.
- The minutes can still run out in a busy month: 212 CI and 215 Security runs ran from 1 to 23
  December. With no payment method GitHub then stops all runs, deploys included, until the next month.
- Someone who already copied the public code still has it.
- Each image is still signed through sigstore, whose log is public: an entry names the repository, the
  workflow and the commit, never the code.
- Outsiders can no longer report a fault through GitHub; the privacy page's address is the way in.

## How we know it holds

- `scripts/tests/go-live-gate.test.mjs` refuses everyone but the owner, other branches, other events
  and a missing confirmation; `scripts/tests/ci-scope.test.mjs` holds what may skip the tests.
- Before the switch: one build and one go-live run with the new workflow (runs 51354521327 and
  51362819219, 23 December 2026). After it: another of each, and a pull request whose checks all ran.
