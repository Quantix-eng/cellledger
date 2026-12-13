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

test("IMPOSSIBLE_STR_CLAIM is displayed as high, never critical (display cap, 2026-12-13)", () => {
  // The committed file still holds the engine output ("critical"): the cap is applied by the schema on read.
  const engineCritical = raw.reports.filter((r: { severity: string }) => r.severity === "critical").length;
  assert.ok(engineCritical > 0, "fixture check: reports.json keeps the unmodified engine output");
  const parsed = reportsFile.parse(raw);
  for (const r of parsed.reports) {
    assert.notEqual(r.severity, "critical", `report ${r.id}`);
    for (const f of r.findings) assert.notEqual(f.severity, "critical", `${r.id} ${f.cell_line}`);
  }
  const str = parsed.reports.flatMap((r) => r.findings).filter((f) => f.flags.includes("IMPOSSIBLE_STR_CLAIM"));
  assert.ok(str.length > 0);
  assert.ok(str.every((f) => f.severity === "high"));
});
