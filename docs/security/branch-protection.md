# Merging into `main`: the checks, and who enforces them

**Since 23 December 2026 nobody but us.** The repository became private that day (ADR 0020), and on the
owner's plan GitHub has no branch protection for a private repository: the command below now answers 403,
"Upgrade to GitHub Pro or make this repository public". A merge with a failed check goes through.

## Before every merge

```powershell
node scripts/merge-ready.mjs 123
```

It fails unless every check in [`required-checks.json`](required-checks.json) passed, nothing else failed
and the branch is up to date with `main`. When it passes it prints the merge command, tied to the commit it
looked at. It is a habit, not a lock (PRACTICES DSO-1): nothing makes anyone run it. GitHub Pro would
bring the lock back; that is the owner's to decide.

A skipped job counts as passed: `scripts/ci-scope.mjs` skips what a change cannot affect.

## When a job is renamed

Change `required-checks.json` in the same pull request. CI's lint job runs
`node scripts/check-required-checks.mjs`, which fails when a name in the list matches no job in `ci.yml` or
`security.yml` (a matrix job's name carries its values in brackets); its tests rename a job and expect the failure.

## What GitHub enforced from 6 to 23 December 2026

[`branch-protection.json`](branch-protection.json) is the unedited answer of
`gh api repos/machetheDM/community-ride-app/branches/main/protection` on 19 December 2026, kept as evidence:

| Setting | Value |
|---|---|
| Required checks | 12: `Lint & Type Check`, `Unit Tests`, `Integration Tests (Postgres)`, `Build`, `Terraform`, the three `Images build (…)` jobs, `Secrets: Gitleaks (full history)`, `Dependencies: npm audit gate`, `IaC: Checkov`, `SAST: CodeQL` |
| Strict (branch must be up to date with `main`) | No |
| Applies to admins | No: an admin can override |
| Reviews required | None |
| Force pushes, deletion | Refused |
| Signed commits, linear history | Not required |
