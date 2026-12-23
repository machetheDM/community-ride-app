import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "@jest/globals";
import { DELETED_ITEMS, KEPT_ITEMS } from "@ride/db/account-deletion";
import { POLICY_SECTIONS, POLICY_UPDATED, privacyContact } from "@/lib/privacy";

const root = path.resolve(__dirname, "../../../../..");
const read = (file: string) => readFileSync(path.join(root, file), "utf8").replace(/\r\n/g, "\n");

const COMPLETE = {
  PRIVACY_RESPONSIBLE_PARTY: "Test Company",
  PRIVACY_ADDRESS: "1 Test Street",
  PRIVACY_INFORMATION_OFFICER: "Test Person",
  PRIVACY_EMAIL: "privacy@example.test",
};

describe("the privacy policy", () => {
  it("is a draft until every part of the responsible party is set", () => {
    expect(privacyContact(COMPLETE)?.email).toBe("privacy@example.test");
    for (const name of Object.keys(COMPLETE)) expect(privacyContact({ ...COMPLETE, [name]: " " })).toBeNull();
    expect(privacyContact({ ...COMPLETE, PRIVACY_EMAIL: "not an address" })).toBeNull();
  });

  it("promises what the deletion page and the apps promise", () => {
    expect(POLICY_SECTIONS.find((s) => s.id === "keep")?.list).toBe(DELETED_ITEMS);
    expect(POLICY_SECTIONS.find((s) => s.id === "kept")?.list).toBe(KEPT_ITEMS);
  });

  it("changes its date when its words change", () => {
    const words = createHash("sha256").update(JSON.stringify(POLICY_SECTIONS)).digest("hex").slice(0, 12);
    // Changed the words? Put today's date in POLICY_UPDATED, and both new values here.
    expect({ updated: POLICY_UPDATED, words }).toEqual({ updated: "23 December 2026", words: "0f501595bc00" });
  });
});

describe("the deletion screen", () => {
  it("is the same in both apps, and both profiles open it and the policy", () => {
    expect(read("apps/driver-app/app/delete-account.tsx")).toBe(read("apps/customer-app/app/delete-account.tsx"));
    for (const app of ["customer-app", "driver-app"]) {
      const profile = read(`apps/${app}/app/(tabs)/profile.tsx`);
      expect(profile).toContain('"/delete-account"');
      expect(profile).toContain("${API_URL}/privacy");
    }
  });
});
