// node --test scripts/tests/ (CI's lint job). ADR 0020: no merge with a failed or missing check.
import { test } from "node:test";
import assert from "node:assert/strict";
import { problems } from "../merge-ready.mjs";

const required = ["Unit Tests", "Images build (api, apps/api/Dockerfile)"];
const passed = required.map((name) => ({ name, bucket: "pass" }));
const withUnit = (bucket) => [{ name: "Unit Tests", bucket }, passed[1]];

test("nothing to say when every required check passed", () => {
  assert.deepEqual(problems(required, passed), []);
});

test("refuses a failed, cancelled or running check", () => {
  for (const bucket of ["fail", "cancel", "pending"]) {
    assert.deepEqual(problems(required, withUnit(bucket)), [`Unit Tests: ${bucket}`]);
  }
});

test("refuses a check that has not reported, and a pull request with none", () => {
  assert.deepEqual(problems(required, [passed[1]]), ["Unit Tests: has not reported"]);
  assert.equal(problems(required, []).length, 2);
});

test("refuses when a check outside the list failed", () => {
  assert.deepEqual(problems(required, [...passed, { name: "Something new", bucket: "fail" }]), ["Something new: fail"]);
});

test("a skipped job counts, and so does a matrix skipped as a whole", () => {
  assert.deepEqual(problems(required, [{ name: "Unit Tests", bucket: "skipping" }, { name: "Images build", bucket: "skipping" }]), []);
});

test("a matrix that passed under its plain name does not stand for its entries", () => {
  assert.deepEqual(problems(required, [passed[0], { name: "Images build", bucket: "pass" }]), [`${required[1]}: has not reported`]);
});

test("a check reported twice needs both to pass", () => {
  assert.deepEqual(problems(required, [...passed, { name: "Unit Tests", bucket: "fail" }]), ["Unit Tests: fail"]);
});

test("refuses an empty list rather than passing everything", () => {
  assert.throws(() => problems([], passed), /empty/);
});
