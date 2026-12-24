/**
 * An in-memory stand-in for the Prisma client: the OTP table, users, the audit
 * log and the refresh-token families a sign-in starts, and nothing else. The
 * refresh-token rules themselves (rotation, reuse) are tested against Postgres in
 * the integration suite, where the conditional writes are real.
 *
 * It understands only the filters the code under test uses and throws on any
 * other, so a query that changes shape fails a test loudly instead of matching
 * everything. It also understands the filters the pre-fix routes used (a lookup
 * by `codeHash`, `update` by id), so the same tests can run against the old code
 * and show what it let through.
 */

export interface FakeOtpRow {
  id: string;
  phone: string;
  codeHash: string;
  attempts: number;
  expiresAt: Date;
  used: boolean;
  createdAt: Date;
}

export interface FakeUser {
  id: string;
  phone: string;
  name: string;
  avatar: string | null;
  role: "CUSTOMER" | "DRIVER" | "RIDER" | "MERCHANT" | "ADMIN";
  isActive: boolean;
  isVerified: boolean;
  tokenVersion: number;
  merchantProfile: { id: string } | null;
}

export interface FakeRefreshFamily {
  id: string;
  userId: string;
  tokenVersion: number;
  expiresAt: Date;
  revokedAt: Date | null;
  revokedReason: string | null;
  tokens: Array<{ tokenHash: string; expiresAt: Date }>;
}

type Where = Record<string, unknown>;
type Data = Record<string, unknown>;

function matches(row: Record<string, unknown>, where: Where): boolean {
  for (const [key, condition] of Object.entries(where)) {
    const value = row[key];
    if (condition === null || typeof condition !== "object" || condition instanceof Date) {
      if (value !== condition) return false;
      continue;
    }
    for (const [op, operand] of Object.entries(condition as Record<string, unknown>)) {
      const left = value instanceof Date ? value.getTime() : (value as number);
      const right = operand instanceof Date ? operand.getTime() : (operand as number);
      if (op === "gt" && !(left > right)) return false;
      else if (op === "gte" && !(left >= right)) return false;
      else if (op === "lt" && !(left < right)) return false;
      else if (!["gt", "gte", "lt"].includes(op)) throw new Error(`fake db: unsupported operator ${key}.${op}`);
    }
  }
  return true;
}

function apply<T extends Record<string, unknown>>(row: T, data: Data): void {
  for (const [key, change] of Object.entries(data)) {
    if (change !== null && typeof change === "object" && !(change instanceof Date)) {
      const op = change as { increment?: number; decrement?: number };
      if (op.increment !== undefined) (row as Record<string, unknown>)[key] = (row[key] as number) + op.increment;
      else if (op.decrement !== undefined) (row as Record<string, unknown>)[key] = (row[key] as number) - op.decrement;
      else throw new Error(`fake db: unsupported update on ${key}`);
    } else {
      (row as Record<string, unknown>)[key] = change;
    }
  }
}

function pick<T extends Record<string, unknown>>(row: T, select?: Record<string, boolean>): Partial<T> | T {
  if (!select) return { ...row };
  return Object.fromEntries(Object.keys(select).map((key) => [key, row[key]])) as Partial<T>;
}

const OTP_FILTERS = new Set(["id", "phone", "codeHash", "used", "attempts", "expiresAt", "createdAt"]);

function checkOtpWhere(where: Where): void {
  for (const key of Object.keys(where)) {
    if (!OTP_FILTERS.has(key)) throw new Error(`fake db: unsupported OtpCode filter ${key}`);
  }
}

function sortBy(rows: FakeOtpRow[], orderBy?: { createdAt?: "asc" | "desc" }): FakeOtpRow[] {
  const direction = orderBy?.createdAt === "desc" ? -1 : 1;
  return [...rows].sort((a, b) => direction * (a.createdAt.getTime() - b.createdAt.getTime()));
}

export function createFakeDb() {
  let sequence = 0;
  const nextId = (prefix: string) => `${prefix}_${++sequence}`;

  const state = {
    otps: [] as FakeOtpRow[],
    portalOtps: [] as FakeOtpRow[],
    users: [] as FakeUser[],
    audits: [] as Array<Record<string, unknown>>,
    families: [] as FakeRefreshFamily[],
    /** The platform's daily SMS counts (AU-9), one row per South African day. */
    smsDays: [] as Array<{ day: string; sent: number; ceilingReachedAt: Date | null }>,
    /** Every `where` passed to `otpCode.findFirst`, for asserting what a lookup was keyed on. */
    otpLookups: [] as Where[],
    /** `@ride/db/rate-counter`'s table, keyed by scope and key. */
    rateCounters: new Map<string, { count: number; resetAt: Date }>(),
  };

  /** One table of sign-in codes, over the rows given. */
  const otpTable = (table: FakeOtpRow[], lookups: Where[]) => ({
    async findMany(args: { where: Where; select?: Record<string, boolean>; orderBy?: { createdAt?: "asc" | "desc" } }) {
      checkOtpWhere(args.where);
      const rows = sortBy(
        table.filter((row) => matches(row as unknown as Record<string, unknown>, args.where)),
        args.orderBy
      );
      return rows.map((row) => pick(row as unknown as Record<string, unknown>, args.select)) as never;
    },
    async findFirst(args: { where: Where; select?: Record<string, boolean>; orderBy?: { createdAt?: "asc" | "desc" } }) {
      checkOtpWhere(args.where);
      lookups.push(args.where);
      const [first] = sortBy(
        table.filter((row) => matches(row as unknown as Record<string, unknown>, args.where)),
        args.orderBy
      );
      return (first ? pick(first as unknown as Record<string, unknown>, args.select) : null) as never;
    },
    async create(args: { data: Partial<FakeOtpRow> & { phone: string; codeHash: string; expiresAt: Date }; select?: Record<string, boolean> }) {
      const row: FakeOtpRow = {
        id: nextId("otp"),
        attempts: 0,
        used: false,
        createdAt: new Date(),
        ...args.data,
      };
      table.push(row);
      return pick(row as unknown as Record<string, unknown>, args.select) as never;
    },
    async updateMany(args: { where: Where; data: Data }) {
      checkOtpWhere(args.where);
      let count = 0;
      for (const row of table) {
        if (matches(row as unknown as Record<string, unknown>, args.where)) {
          apply(row as unknown as Record<string, unknown>, args.data);
          count++;
        }
      }
      return { count };
    },
    // Used only by the pre-fix routes.
    async update(args: { where: { id: string }; data: Data }) {
      const row = table.find((r) => r.id === args.where.id);
      if (!row) throw new Error("fake db: record to update not found");
      apply(row as unknown as Record<string, unknown>, args.data);
      return { ...row };
    },
  });

  const db = {
    state,

    reset() {
      state.otps.length = 0;
      state.portalOtps.length = 0;
      state.users.length = 0;
      state.audits.length = 0;
      state.families.length = 0;
      state.smsDays.length = 0;
      state.otpLookups.length = 0;
      state.rateCounters.clear();
    },

    /**
     * Only the one raw statement the routes under test make: `countHits`'s upsert
     * (`packages/db/src/rate-counter.ts`), whose values are scope, key, hits and
     * window in that order. Anything else is refused, so a new raw query fails here
     * rather than passing against a fake that ignored it.
     */
    async $queryRaw(strings: TemplateStringsArray, ...values: unknown[]) {
      if (!strings.join("?").includes('INSERT INTO "ride"."RateCounter"')) {
        throw new Error("fake db: unsupported raw query");
      }
      const [scope, key, hits, windowMs] = values as [string, string, number, number];
      const id = `${scope}\u0000${key}`;
      const now = Date.now();
      const row = state.rateCounters.get(id);
      const next =
        !row || row.resetAt.getTime() <= now
          ? { count: hits, resetAt: new Date(now + windowMs) }
          : { count: row.count + hits, resetAt: row.resetAt };
      state.rateCounters.set(id, next);
      return [{ ...next }] as never;
    },

    addUser(user: Partial<FakeUser> & { phone: string }): FakeUser {
      const row: FakeUser = {
        id: nextId("user"),
        name: "Test User",
        avatar: null,
        role: "CUSTOMER",
        isActive: true,
        isVerified: true,
        tokenVersion: 0,
        merchantProfile: null,
        ...user,
      };
      state.users.push(row);
      return row;
    },

    otpCode: otpTable(state.otps, state.otpLookups),
    /** The portal's own codes (threat model OC-8). */
    portalOtpCode: otpTable(state.portalOtps, []),

    user: {
      async findUnique(args: { where: { id?: string; phone?: string }; select?: Record<string, unknown> }) {
        const row = state.users.find((u) =>
          args.where.id !== undefined ? u.id === args.where.id : u.phone === args.where.phone
        );
        return (row ? { ...row } : null) as never;
      },
      async create(args: { data: Partial<FakeUser> & { phone: string } }) {
        return { ...db.addUser(args.data) } as never;
      },
      async update(args: { where: { id: string }; data: Data; select?: Record<string, boolean> }) {
        const row = state.users.find((u) => u.id === args.where.id);
        if (!row) throw new Error("fake db: user to update not found");
        apply(row as unknown as Record<string, unknown>, args.data);
        return pick(row as unknown as Record<string, unknown>, args.select) as never;
      },
    },

    /** Interactive transactions run against the same state; nothing here rolls back. */
    async $transaction<T>(fn: (tx: never) => Promise<T>): Promise<T> {
      return fn(db as never);
    },

    refreshTokenFamily: {
      async create(args: {
        data: {
          userId: string;
          tokenVersion: number;
          expiresAt: Date;
          tokens: { create: { tokenHash: string; expiresAt: Date } };
        };
        select?: Record<string, boolean>;
      }) {
        const row: FakeRefreshFamily = {
          id: nextId("family"),
          userId: args.data.userId,
          tokenVersion: args.data.tokenVersion,
          expiresAt: args.data.expiresAt,
          revokedAt: null,
          revokedReason: null,
          tokens: [{ tokenHash: args.data.tokens.create.tokenHash, expiresAt: args.data.tokens.create.expiresAt }],
        };
        state.families.push(row);
        return pick(row as unknown as Record<string, unknown>, args.select) as never;
      },
      async updateMany(args: { where: Where; data: Data }) {
        for (const key of Object.keys(args.where)) {
          if (!["id", "userId", "revokedAt"].includes(key)) throw new Error(`fake db: unsupported family filter ${key}`);
        }
        let count = 0;
        for (const row of state.families) {
          if (matches(row as unknown as Record<string, unknown>, args.where)) {
            apply(row as unknown as Record<string, unknown>, args.data);
            count++;
          }
        }
        return { count };
      },
    },

    smsDailyCount: {
      async updateMany(args: { where: Where; data: Data }) {
        for (const key of Object.keys(args.where)) {
          if (!["day", "sent", "ceilingReachedAt"].includes(key)) throw new Error(`fake db: unsupported SmsDailyCount filter ${key}`);
        }
        let count = 0;
        for (const row of state.smsDays) {
          if (matches(row as unknown as Record<string, unknown>, args.where)) {
            apply(row as unknown as Record<string, unknown>, args.data);
            count++;
          }
        }
        return { count };
      },
      // `skipDuplicates`, as Postgres's ON CONFLICT DO NOTHING: a day that has a row keeps it.
      async createMany(args: { data: { day: string; sent: number }; skipDuplicates: true }) {
        if (state.smsDays.some((row) => row.day === args.data.day)) return { count: 0 };
        state.smsDays.push({ ...args.data, ceilingReachedAt: null });
        return { count: 1 };
      },
    },

    auditLog: {
      async createMany(args: { data: Record<string, unknown> }) {
        state.audits.push(args.data);
        return { count: 1 };
      },
    },
  };

  return db;
}

export type FakeDb = ReturnType<typeof createFakeDb>;

/** One instance for `jest.mock` factories, which cannot close over test-scope variables. */
export const sharedFakeDb = createFakeDb();
