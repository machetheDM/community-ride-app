import { describe, expect, it } from "@jest/globals";
import { readdirSync } from "node:fs";
import { join } from "node:path";

/**
 * Prisma applies migrations in the order their folder names sort as text, not as
 * numbers. A folder named "10_…" sorted between "1_…" and "2_…", so it ran before
 * migrations it was written after (found on 16 December 2026, harmless that time).
 * Name the next one "9b_…", "9c_…" and so on, so that text order is the order
 * they were written in.
 */
const dir = join(__dirname, "../../../../../packages/db/prisma/migrations");
const names = readdirSync(dir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

describe("migration folders", () => {
  it("exist", () => {
    expect(names.length).toBeGreaterThan(0);
  });

  it("sort as text in the order they were written", () => {
    // Prefix as written: the leading number, then any letters ("9a" after "9").
    const key = (name: string) => {
      const match = /^(\d+)([a-z]*)_/.exec(name);
      if (!match) throw new Error(`Migration folder without a number prefix: ${name}`);
      return [Number(match[1]), match[2]] as const;
    };
    const written = [...names].sort((a, b) => {
      const [na, la] = key(a);
      const [nb, lb] = key(b);
      return na - nb || la.localeCompare(lb);
    });
    const asPrisma = [...names].sort();
    expect(asPrisma).toEqual(written);
  });
});
