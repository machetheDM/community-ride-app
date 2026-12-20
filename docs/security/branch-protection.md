# Branch protection on `main`: the record

GitHub keeps branch protection outside the repository, so a change to it leaves no trace in a pull
request. [`branch-protection.json`](branch-protection.json) is the unedited answer of

```powershell
gh api repos/machetheDM/community-ride-app/branches/main/protection
```

on the date in its `recorded` field. It is evidence for PRACTICES DSO-1 (every change reaches `main`
through a pull request whose checks ran) and the input to `scripts/check-required-checks.mjs`.

## As recorded on 19 December 2026

Switched on 6 December 2026, unchanged since:

| Setting | Value |
|---|---|
| Required checks | 12: `Lint & Type Check`, `Unit Tests`, `Integration Tests (Postgres)`, `Build`, `Terraform`, the three `Images build (…)` jobs, `Secrets: Gitleaks (full history)`, `Dependencies: npm audit gate`, `IaC: Checkov`, `SAST: CodeQL` |
| Strict (branch must be up to date with `main`) | No |
| Applies to admins | No: an admin can override |
| Reviews required | None |
| Force pushes, deletion | Refused |
| Signed commits, linear history | Not required |

## The check that keeps it true

CI's lint job runs `node scripts/check-required-checks.mjs`. GitHub matches a required check by the
job's name (with a matrix job's values in brackets), so renaming a job in `ci.yml` or
`security.yml` would leave every pull request waiting for a check that never reports. The script
fails the build when a name in the record no longer matches any job; its tests
(`scripts/tests/check-required-checks.test.mjs`) rename a job and expect the failure.

## When the protection changes

In the same pull request as the job rename or the setting change:

1. Change the protection in GitHub (the owner: Settings, Branches).
2. Record it again, from the repository root:

   ```powershell
   gh api repos/machetheDM/community-ride-app/branches/main/protection | Out-File -Encoding utf8 $env:TEMP\bp.json
   node -e "const fs=require('fs');const r=JSON.parse(fs.readFileSync(process.argv[1],'utf8').replace(/^\uFEFF/,''));fs.writeFileSync('docs/security/branch-protection.json',JSON.stringify({recorded:new Date().toISOString().slice(0,10),command:'gh api repos/machetheDM/community-ride-app/branches/main/protection',note:'The output of the command above on the date recorded, unedited. Refresh it with docs/security/branch-protection.md whenever the protection changes; scripts/check-required-checks.mjs reads response.required_status_checks.contexts.',response:r},null,2)+'\n')" "$env:TEMP\bp.json"
   ```

3. Update the table above and the branch-protection line in `AGENTS.md` (Conventions, Git).

The record can fall behind GitHub without the build noticing: the script compares the record
with the workflows, not with GitHub, so CI needs no token that can read repository settings.
