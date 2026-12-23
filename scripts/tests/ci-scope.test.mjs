// node --test scripts/tests/ (CI's lint job). A wrong "nothing to test" here would hide a broken change.
import { test } from "node:test";
import assert from "node:assert/strict";
import { scope } from "../ci-scope.mjs";

test("notes alone skip the heavy jobs", () => {
  assert.deepEqual(scope(["docs/PLAN.md", "AGENTS.md", "docs/ui/a.webp", "marketing/a.png"]), { code: false, images: false });
});

test("one file of code among the notes runs them", () => {
  for (const file of ["apps/api/src/lib/auth.ts", "packages/db/prisma/schema.prisma", "infra/gcp/iam.tf", "scripts/x.mjs", ".github/workflows/deploy.yml", "apps/api/README.md", "marketing/brand/a.mjs"]) {
    assert.equal(scope(["docs/PLAN.md", file]).code, true, file);
  }
});

test("what shapes an image rebuilds the images", () => {
  for (const file of ["apps/api/Dockerfile", ".dockerignore", "package-lock.json", "packages/new/package.json", "apps/api/next.config.ts", "apps/merchant-portal/public/icons/a.png", ".github/workflows/ci.yml"]) {
    assert.deepEqual(scope([file]), { code: true, images: true }, file);
  }
  assert.equal(scope(["apps/api/src/lib/auth.ts"]).images, false);
});

test("an empty or unreadable list runs everything", () => {
  assert.deepEqual(scope([]), { code: true, images: true });
  assert.deepEqual(scope(["", " "]), { code: true, images: true });
});
