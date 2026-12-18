/**
 * The migration job (infra/gcp/cloudrun.tf, google_cloud_run_v2_job.migrate):
 * apply every migration, then give each workload's database user its group role.
 * ADR 0012; threat model IN-4.
 *
 * Why a tunnel. `prisma migrate deploy` runs Prisma's own schema engine, not
 * `pg`. Its strict TLS mode checks the server's name against the address, and a
 * Cloud SQL certificate names the instance, not its private IP: tested on 6
 * December 2026 in this image against a server with such a certificate, strict
 * mode refused with "certificate verify failed (IP address mismatch)", and the
 * other modes connect without checking anything. So the job opens a local
 * listener on 127.0.0.1 that does what Cloud SQL's Auth Proxy does: it asks the
 * real server for TLS, verifies its certificate against the instance's CA with
 * Node's `tls` (the same options as the apps, `serverTlsOptions`), and only then
 * passes bytes. The engine connects to the listener without TLS; that leg never
 * leaves the container.
 *
 * Environment:
 *   DATABASE_URL           the schema owner's connection string (Secret Manager,
 *                          database-migrate-url): user, password, private IP
 *   DATABASE_SERVER_CA     the instance's server CA, PEM (set by Terraform)
 *   DATABASE_ROLE_MEMBERS  "ride_api=<iam user>,ride_portal=<iam user>,ride_prune=<iam user>"
 *                          (ride_remind=<iam user> once the reminder job exists)
 *                          (Terraform)
 *
 * Exits non-zero on any failure, which fails the job and stops the deploy.
 */
import { spawn } from "node:child_process";
import net from "node:net";
import path from "node:path";
import tls from "node:tls";
import { Client } from "pg";
import { onCloudRun, poolConfigFromEnv, serverTlsOptions, type DatabaseEnv } from "../src/connection";

/** The 8-byte SSLRequest every Postgres client sends before TLS (protocol 1234.5679). */
const SSL_REQUEST = Buffer.from([0, 0, 0, 8, 0x04, 0xd2, 0x16, 0x2f]);

/**
 * Only these group roles may be handed out; they are created by migrations 8_db_roles
 * and 9e_customer_intelligence (ride_remind, the reminder job).
 */
export const WORKLOAD_ROLES = ["ride_api", "ride_portal", "ride_prune", "ride_remind"] as const;

export interface Tunnel {
  port: number;
  close(): Promise<void>;
}

/**
 * Listens on 127.0.0.1 (a free port) and forwards each connection to
 * `target`, but only after the target has agreed to TLS and presented a
 * certificate that chains to `ca`. A refused or unverified server closes the
 * client's connection; nothing is ever forwarded in the clear.
 */
export function openVerifiedTunnel(
  target: { host: string; port: number },
  ca: string,
  log: (line: string) => void = (line) => console.error(line)
): Promise<Tunnel> {
  const tlsOptions = serverTlsOptions(ca);
  const sockets = new Set<net.Socket>();

  const server = net.createServer((client) => {
    sockets.add(client);
    client.on("close", () => sockets.delete(client));
    client.on("error", () => undefined);
    // Hold what the engine sends (its startup message) until TLS is up.
    client.pause();

    const upstream = net.connect(target.port, target.host);
    sockets.add(upstream);
    upstream.on("close", () => sockets.delete(upstream));
    const fail = (why: string) => {
      log(`[migrate-job] database connection refused: ${why}`);
      upstream.destroy();
      client.destroy();
    };
    upstream.once("error", (e) => fail(e.message));
    upstream.once("connect", () => upstream.write(SSL_REQUEST));
    upstream.once("data", (reply) => {
      if (reply.length !== 1 || reply[0] !== 0x53 /* "S" */) {
        fail("the server did not agree to TLS");
        return;
      }
      upstream.removeAllListeners("error");
      const secure = tls.connect({ ...tlsOptions, socket: upstream });
      secure.once("error", (e) => fail(e.message));
      secure.once("secureConnect", () => {
        secure.removeAllListeners("error");
        secure.on("error", () => client.destroy());
        client.pipe(secure);
        secure.pipe(client);
        client.resume();
      });
    });
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const port = (server.address() as net.AddressInfo).port;
      resolve({
        port,
        close: () =>
          new Promise<void>((done) => {
            for (const s of sockets) s.destroy();
            server.close(() => done());
          }),
      });
    });
  });
}

/** "ride_api=a@p.iam,ride_portal=b@p.iam,…" → pairs; refuses any other group role. */
export function parseRoleMembers(raw: string | undefined): Array<{ role: string; member: string }> {
  if (!raw?.trim()) return [];
  return raw.split(",").map((pair) => {
    const [role, member, ...rest] = pair.split("=").map((s) => s.trim());
    if (!role || !member || rest.length > 0) throw new Error(`DATABASE_ROLE_MEMBERS: cannot read "${pair}".`);
    if (!(WORKLOAD_ROLES as readonly string[]).includes(role)) {
      throw new Error(`DATABASE_ROLE_MEMBERS: "${role}" is not a workload role (${WORKLOAD_ROLES.join(", ")}).`);
    }
    return { role, member };
  });
}

/**
 * GRANT each group role to its database user, then read the membership back.
 * Idempotent: it runs on every deploy, so a user re-created by Terraform gets
 * its role again without anyone connecting by hand.
 */
export async function grantRoleMembers(db: Client, pairs: Array<{ role: string; member: string }>): Promise<void> {
  for (const { role, member } of pairs) {
    const found = await db.query<{ rolname: string }>("SELECT rolname FROM pg_roles WHERE rolname = ANY($1)", [[role, member]]);
    const names = new Set(found.rows.map((r) => r.rolname));
    if (!names.has(role)) throw new Error(`Role ${role} does not exist: did migration 8_db_roles run as a user that may create roles?`);
    if (!names.has(member)) throw new Error(`Database user ${member} does not exist: Terraform creates it (google_sql_user).`);
    await db.query(`GRANT ${db.escapeIdentifier(role)} TO ${db.escapeIdentifier(member)}`);
    const check = await db.query<{ ok: boolean }>("SELECT pg_has_role($1, $2, 'MEMBER') AS ok", [member, role]);
    if (!check.rows[0]?.ok) throw new Error(`${member} is still not a member of ${role}.`);
    console.log(`[migrate-job] ${member} is a member of ${role}`);
  }
}

function runPrismaMigrate(databaseUrl: string): Promise<number> {
  const cli = path.resolve(__dirname, "../../../node_modules/prisma/build/index.js");
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cli, "migrate", "deploy"], {
      cwd: path.resolve(__dirname, ".."),
      env: { ...process.env, DATABASE_URL: databaseUrl, PRISMA_HIDE_UPDATE_MESSAGE: "1" },
      stdio: "inherit",
    });
    child.once("error", reject);
    child.once("exit", (code) => resolve(code ?? 1));
  });
}

export async function main(env: DatabaseEnv & { DATABASE_ROLE_MEMBERS?: string } = process.env): Promise<number> {
  // Validates the settings (and refuses an unverified server on Cloud Run)
  // before anything connects.
  const poolConfig = poolConfigFromEnv(env);
  const pairs = parseRoleMembers(env.DATABASE_ROLE_MEMBERS);
  const ca = env.DATABASE_SERVER_CA?.trim();

  let tunnel: Tunnel | undefined;
  let engineUrl = env.DATABASE_URL!;
  if (ca) {
    const real = new URL(engineUrl);
    tunnel = await openVerifiedTunnel({ host: real.hostname, port: real.port ? Number(real.port) : 5432 }, ca);
    const local = new URL(engineUrl);
    local.hostname = "127.0.0.1";
    local.port = String(tunnel.port);
    for (const key of ["sslmode", "sslcert", "sslaccept", "sslidentity", "sslpassword", "sslrootcert"]) local.searchParams.delete(key);
    // TLS is the tunnel's job; the engine's leg stays inside the container.
    local.searchParams.set("sslmode", "disable");
    engineUrl = local.toString();
  } else if (onCloudRun(env)) {
    throw new Error("unreachable: poolConfigFromEnv refuses this");
  }

  try {
    const code = await runPrismaMigrate(engineUrl);
    if (code !== 0) return code;
    if (pairs.length > 0) {
      const db = new Client(poolConfig);
      await db.connect();
      try {
        await grantRoleMembers(db, pairs);
      } finally {
        await db.end();
      }
    }
    return 0;
  } finally {
    await tunnel?.close();
  }
}

if (require.main === module) {
  main().then(
    (code) => process.exit(code),
    (e: unknown) => {
      console.error(`[migrate-job] ${e instanceof Error ? e.message : String(e)}`);
      process.exit(1);
    }
  );
}
