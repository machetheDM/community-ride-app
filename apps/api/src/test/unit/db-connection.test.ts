import { readFileSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import tls from "node:tls";
import { afterEach, describe, expect, it } from "@jest/globals";
import { poolConfigFromEnv, serverTlsOptions } from "@ride/db/connection";
import { openVerifiedTunnel, type Tunnel } from "../../../../../packages/db/scripts/migrate-job";

/**
 * How the apps and the migration job connect to Cloud SQL (ADR 0012): which
 * settings turn on certificate verification and IAM sign-in, what is refused,
 * and the migration job's tunnel against a fake database server that speaks
 * Postgres's TLS opening. The fixtures are test-only (fixtures/db-tls/README.md).
 */

const FIXTURES = path.join(__dirname, "fixtures", "db-tls");
const read = (name: string) => readFileSync(path.join(FIXTURES, name), "utf8");
const CA = read("ca.pem");
const OTHER_CA = read("other-ca.pem");

const PRIVATE_URL = "postgresql://community-ride-api%40proj.iam@10.20.0.3:5432/community_ride";

describe("poolConfigFromEnv", () => {
  it("passes a local URL through unchanged when no CA is set (Docker, CI, the integration tests)", () => {
    const url = "postgresql://ride:throwaway@127.0.0.1:5461/ride_it";
    expect(poolConfigFromEnv({ DATABASE_URL: url })).toEqual({ connectionString: url });
  });

  it("does not throw on import when DATABASE_URL is unset; the pool fails on its first connection", () => {
    expect(poolConfigFromEnv({})).toEqual({ connectionString: undefined });
  });

  it("refuses, on Cloud Run, a database whose certificate it cannot verify", () => {
    expect(() => poolConfigFromEnv({ DATABASE_URL: "postgresql://u:p@10.20.0.3/db?sslmode=no-verify", K_SERVICE: "community-ride-api" })).toThrow(
      /must be verified/
    );
    expect(() => poolConfigFromEnv({ DATABASE_URL: "postgresql://u:p@10.20.0.3/db", CLOUD_RUN_JOB: "community-ride-migrate" })).toThrow(
      /must be verified/
    );
  });

  it("lets an image build on Cloud Build or a laptop use its unreachable loopback placeholder", () => {
    const url = "postgresql://build:build@127.0.0.1:59999/build";
    expect(poolConfigFromEnv({ DATABASE_URL: url, K_SERVICE: "x" })).toEqual({ connectionString: url });
  });

  it("verifies the server against the given CA, and ignores any sslmode in the URL", () => {
    const config = poolConfigFromEnv({
      DATABASE_URL: "postgresql://ride_migrator:pw@10.20.0.3:5432/community_ride?sslmode=no-verify",
      DATABASE_SERVER_CA: CA,
    });
    expect(config).not.toHaveProperty("connectionString");
    expect(config).toMatchObject({ host: "10.20.0.3", port: 5432, database: "community_ride", user: "ride_migrator", password: "pw" });
    expect(config.ssl).toMatchObject({ ca: CA.trim(), rejectUnauthorized: true });
  });

  it("signs in with a fresh token per connection when IAM sign-in is on, and decodes the IAM user name", async () => {
    let issued = 0;
    const config = poolConfigFromEnv(
      { DATABASE_URL: PRIVATE_URL, DATABASE_SERVER_CA: CA, DATABASE_IAM_AUTH: "true" },
      async () => `token-${++issued}`
    );
    expect(config.user).toBe("community-ride-api@proj.iam");
    expect(typeof config.password).toBe("function");
    const password = config.password as () => Promise<string>;
    expect(await password()).toBe("token-1");
    expect(await password()).toBe("token-2");
  });

  it("never sends a token to an unverified server", () => {
    expect(() => poolConfigFromEnv({ DATABASE_URL: PRIVATE_URL, DATABASE_IAM_AUTH: "true" })).toThrow(/never sent to an unverified server/);
  });

  it("refuses a password in the URL alongside IAM sign-in", () => {
    expect(() =>
      poolConfigFromEnv({ DATABASE_URL: "postgresql://a%40p.iam:leftover@10.20.0.3/db", DATABASE_SERVER_CA: CA, DATABASE_IAM_AUTH: "true" })
    ).toThrow(/remove one of them/);
  });

  it("refuses a CA that is not a PEM certificate", () => {
    expect(() => serverTlsOptions("not a certificate")).toThrow(/PEM/);
  });
});

/**
 * A stand-in for Cloud SQL: answers the 8-byte SSLRequest with "S" (or "N"),
 * then speaks TLS with a certificate named `project:instance` and no IP, and
 * echoes whatever arrives.
 */
async function fakeDatabase(answer: "S" | "N" = "S"): Promise<{ port: number; close(): Promise<void> }> {
  const key = read("server.key");
  const cert = read("server.pem");
  const sockets = new Set<net.Socket>();
  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.once("data", (request) => {
      expect(request.length).toBe(8);
      socket.write(answer);
      if (answer !== "S") return;
      const secure = new tls.TLSSocket(socket, { isServer: true, key, cert });
      secure.on("error", () => socket.destroy());
      secure.on("data", (chunk) => secure.write(chunk));
    });
    socket.on("error", () => undefined);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    port: (server.address() as net.AddressInfo).port,
    close: () =>
      new Promise((resolve) => {
        for (const s of sockets) s.destroy();
        server.close(() => resolve());
      }),
  };
}

/** Connects to the tunnel, sends `ping`, and resolves with what came back before the socket closed. */
function exchange(port: number): Promise<string> {
  return new Promise((resolve) => {
    const socket = net.connect(port, "127.0.0.1");
    let received = "";
    socket.on("data", (chunk) => {
      received += chunk.toString();
      if (received === "ping") socket.end();
    });
    socket.on("error", () => undefined);
    socket.on("close", () => resolve(received));
    socket.write("ping");
  });
}

describe("the migration job's verified tunnel", () => {
  let tunnel: Tunnel | undefined;
  let db: { close(): Promise<void> } | undefined;
  afterEach(async () => {
    await tunnel?.close();
    await db?.close();
    tunnel = db = undefined;
  });

  it("forwards once the server's certificate chains to the instance's CA, though it names no IP", async () => {
    const fake = await fakeDatabase();
    db = fake;
    tunnel = await openVerifiedTunnel({ host: "127.0.0.1", port: fake.port }, CA, () => undefined);
    expect(await exchange(tunnel.port)).toBe("ping");
  });

  it("refuses a server whose certificate another CA signed, and forwards nothing", async () => {
    const fake = await fakeDatabase();
    db = fake;
    const log: string[] = [];
    tunnel = await openVerifiedTunnel({ host: "127.0.0.1", port: fake.port }, OTHER_CA, (line) => log.push(line));
    expect(await exchange(tunnel.port)).toBe("");
    expect(log.join("\n")).toMatch(/refused/);
  });

  it("refuses a server that will not speak TLS", async () => {
    const fake = await fakeDatabase("N");
    db = fake;
    const log: string[] = [];
    tunnel = await openVerifiedTunnel({ host: "127.0.0.1", port: fake.port }, CA, (line) => log.push(line));
    expect(await exchange(tunnel.port)).toBe("");
    expect(log.join("\n")).toMatch(/did not agree to TLS/);
  });
});
