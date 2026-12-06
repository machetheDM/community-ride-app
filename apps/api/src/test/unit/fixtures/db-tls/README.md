# Test-only TLS fixtures for the database connection tests

Made on 6 December 2026 with `openssl` for `db-connection.test.ts`, valid until 2056. They protect
nothing and are trusted by nothing outside that test.

| File | What it is |
|---|---|
| `ca.pem` | A CA standing in for a Cloud SQL instance's server CA |
| `server.pem`, `server.key` | A server certificate signed by it, named like Cloud SQL's (`project:instance`), with no IP address in it |
| `other-ca.pem` | An unrelated CA, for the refusal tests |

`server.key` is a private key on purpose: the fake database server in the test needs one. Its
Gitleaks finding is accepted by fingerprint in `.gitleaksignore`.
