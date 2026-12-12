// The committed reports.json must match the contract, including the human-labelled measures.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { reportsFile, validationMetrics } from "./schemas.ts";

const raw = JSON.parse(readFileSync(path.join(process.cwd(), "public", "reports.json"), "utf-8"));

test("reports.json matches the reports contract", () => {
  const parsed = reportsFile.safeParse(raw);
  assert.ok(parsed.success, parsed.success ? "" : JSON.stringify(parsed.error.issues.slice(0, 3)));
});

test("the measured precision block is present and well-formed", () => {
  const pr = raw.meta.honesty?.precision_recall;
  assert.equal(typeof pr, "object", "precision_recall should hold the labelled measures, not a placeholder");
  const parsed = validationMetrics.safeParse(pr);
  assert.ok(parsed.success, parsed.success ? "" : JSON.stringify(parsed.error.issues.slice(0, 3)));
});
