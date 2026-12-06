import type { PoolConfig } from "pg";
import type { ConnectionOptions } from "node:tls";

/**
 * How every workload connects to Postgres (ADR 0012, threat model IN-4).
 *
 * Three settings, all read from the environment:
 *
 * - `DATABASE_URL`: host, port, database and user. On Cloud Run it carries no
 *   password for the API and the portal: they sign in as their own service
 *   account with Cloud SQL IAM database authentication.
 * - `DATABASE_SERVER_CA`: the Cloud SQL instance's server CA, as PEM text. When it
 *   is set, the server must present a certificate signed by it, or the connection
 *   is refused.
 * - `DATABASE_IAM_AUTH=true`: the password is a short-lived OAuth token for the
 *   runtime's own service account, fetched for each new connection.
 *
 * Without `DATABASE_SERVER_CA` the URL is passed to `pg` unchanged, so local
 * Docker databases, CI and the integration tests behave exactly as before. On
 * Cloud Run (which sets `K_SERVICE` for services and `CLOUD_RUN_JOB` for jobs) a
 * connection without a verified server is refused instead of made.
 *
 * Why the hostname is not checked: Cloud SQL's default server CA is per instance
 * (GOOGLE_MANAGED_INTERNAL_CA), its server certificate names the instance, not
 * the private address, and Google's guide says that for this mode "verifying the
 * CA also verifies the server identity since each instance has a unique CA"
 * (docs.cloud.google.com/sql/docs/postgres/configure-ssl-instance, read 6
 * December 2026). So the chain is verified against that one CA (libpq's
 * `verify-ca`), and the name check, which would always fail on an IP address, is
 * skipped. Trusting the CA of this instance alone is what makes that safe: no
 * public CA is in the list.
 */

export interface DatabaseEnv {
  // Any environment is accepted (process.env included); only these keys are read.
  [key: string]: string | undefined;
  DATABASE_URL?: string;
  DATABASE_SERVER_CA?: string;
  DATABASE_IAM_AUTH?: string;
  K_SERVICE?: string;
  CLOUD_RUN_JOB?: string;
}

/** Supplies a fresh access token; injected in tests, Google's ADC in production. */
export type TokenSource = () => Promise<string>;

/** Narrowest scope Google documents for IAM database sign-in. */
export const SQL_LOGIN_SCOPE = "https://www.googleapis.com/auth/sqlservice.login";

const LOOPBACK = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

export function onCloudRun(env: DatabaseEnv): boolean {
  return Boolean(env.K_SERVICE || env.CLOUD_RUN_JOB);
}

/**
 * TLS options that accept exactly one server: one whose certificate chains to
 * `ca`. Node checks the chain and expiry (`rejectUnauthorized`); only the
 * hostname comparison is replaced (see the note at the top of this file).
 */
export function serverTlsOptions(ca: string): ConnectionOptions {
  if (!ca.includes("-----BEGIN CERTIFICATE-----")) {
    throw new Error("DATABASE_SERVER_CA is not a PEM certificate.");
  }
  return {
    ca,
    rejectUnauthorized: true,
    checkServerIdentity: () => undefined,
  };
}

let defaultTokens: TokenSource | undefined;

/** Application Default Credentials: the runtime's own service account on Cloud Run. */
function googleTokenSource(): TokenSource {
  defaultTokens ??= async () => {
    // Loaded only when IAM sign-in is on, so local runs and tests never load it.
    const { GoogleAuth } = await import("google-auth-library");
    const auth = new GoogleAuth({ scopes: [SQL_LOGIN_SCOPE] });
    const token = await auth.getAccessToken();
    if (!token) throw new Error("No access token for IAM database sign-in.");
    return token;
  };
  return defaultTokens;
}

/**
 * The `pg` pool settings for this environment. Throws, rather than connecting
 * unverified, when the settings are inconsistent.
 */
export function poolConfigFromEnv(env: DatabaseEnv = process.env, tokens?: TokenSource): PoolConfig {
  const raw = env.DATABASE_URL;
  // Unset, as before ADR 0012: nothing fails on import (unit tests import the
  // client without a database); the pool fails when it first connects.
  if (!raw) return { connectionString: raw };

  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("DATABASE_URL is not a valid URL.");
  }

  const ca = env.DATABASE_SERVER_CA?.trim();
  const iam = env.DATABASE_IAM_AUTH === "true";

  if (!ca) {
    if (iam) throw new Error("DATABASE_IAM_AUTH needs DATABASE_SERVER_CA: a token is never sent to an unverified server.");
    if (onCloudRun(env) && !LOOPBACK.has(url.hostname)) {
      throw new Error("DATABASE_SERVER_CA is not set. On Cloud Run the database's certificate must be verified.");
    }
    // Unchanged from before ADR 0012: local Docker, CI, the integration tests.
    return { connectionString: raw };
  }

  // Built field by field, never from the connection string: `pg` lets an
  // `sslmode` in the URL replace the `ssl` object below, which would quietly
  // turn verification off again.
  const user = decodeURIComponent(url.username);
  const urlPassword = decodeURIComponent(url.password);
  if (iam && urlPassword) {
    throw new Error("DATABASE_URL carries a password while DATABASE_IAM_AUTH is on; remove one of them.");
  }
  return {
    host: url.hostname,
    port: url.port ? Number(url.port) : 5432,
    database: decodeURIComponent(url.pathname.replace(/^\//, "")),
    user,
    password: iam ? (tokens ?? googleTokenSource()) : urlPassword || undefined,
    ssl: serverTlsOptions(ca),
  };
}
