import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "@jest/globals";
import { CATEGORIES_BY_ABOUT, CATEGORIES_BY_SIDE, HOLDABLE_ROLES, holdable, type ReportAboutName } from "@ride/db/reports";
import { TERMS_DRAFT, TERMS_VERSION } from "@ride/db/terms";
import { TERMS_SECTIONS, TERMS_UPDATED } from "@/lib/terms";
import { REASONS_ABOUT, REPORT_CATEGORIES } from "../../../../customer-app/lib/reports";

const root = path.resolve(__dirname, "../../../../..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8").replace(/\r\n/g, "\n");
const words = JSON.stringify(TERMS_SECTIONS);

describe("the terms of use (ADR 0021)", () => {
  it("get a new version when their words change, so everyone is asked again", () => {
    const hash = createHash("sha256").update(words).digest("hex").slice(0, 12);
    // Changed the words? Give TERMS_VERSION a new value, put today's date in TERMS_UPDATED, and all three here.
    expect({ version: TERMS_VERSION, updated: TERMS_UPDATED, hash }).toEqual({
      version: "2026-12-23-draft",
      updated: "23 December 2026",
      hash: "1e342cbe72cc",
    });
  });

  it("say they are a draft until they are approved", () => {
    expect(TERMS_VERSION.endsWith("-draft")).toBe(TERMS_DRAFT);
  });

  it("name no company form or registration number: there is no registered company yet", () => {
    expect(words + read("apps/api/src/app/terms/page.tsx")).not.toMatch(/\(Pty\)|\bLtd\b|registration number|\b\d{4}\/\d{6}\/\d{2}\b/i);
  });

  it("forbid what Google's policy asks for, and say how to report and block", () => {
    const forbidden = TERMS_SECTIONS.find((s) => s.id === "respect")?.list?.join(" ") ?? "";
    for (const word of ["Threats", "harassment", "hate", "Sexual", "child", "illegal"]) expect(forbidden).toContain(word);
    const how = TERMS_SECTIONS.find((s) => s.id === "report")?.list?.join(" ") ?? "";
    expect(how).toContain("tap Report");
    expect(how).toContain("tap Block");
  });

  it("are asked for by both apps, over every screen", () => {
    for (const [app, name] of [["customer-app", "customer"], ["driver-app", "driver"]]) {
      const layout = read(`apps/${app}/app/_layout.tsx`);
      expect(layout.indexOf(`<TermsGate app="${name}" />`)).toBeGreaterThan(layout.indexOf("<AppStack />"));
      expect(read(`apps/${app}/app/(tabs)/profile.tsx`)).toContain('"/blocked"');
    }
  });
});

describe("what the apps offer to report", () => {
  const values = (reasons: { value: string }[]) => reasons.map((r) => r.value).sort();

  it("is what the server accepts, for each person and each side", () => {
    for (const about of Object.keys(CATEGORIES_BY_ABOUT) as ReportAboutName[]) {
      expect(values(REASONS_ABOUT[about])).toEqual([...CATEGORIES_BY_ABOUT[about]].sort());
    }
    for (const side of ["PASSENGER", "OPERATOR"] as const) {
      expect(values(REPORT_CATEGORIES[side])).toEqual([...CATEGORIES_BY_SIDE[side]].sort());
    }
  });

  it("can end in a hold for anyone who starts or takes jobs, never for a shop or an admin", () => {
    expect(HOLDABLE_ROLES.every(holdable)).toBe(true);
    expect(["MERCHANT", "ADMIN"].some(holdable)).toBe(false);
  });
});
