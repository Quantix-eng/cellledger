// The committed descendants.json and literature_trend.json must match their contracts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { descendantsFile, trendFile } from "./schemas.ts";

const read = (f: string) => JSON.parse(readFileSync(path.join(process.cwd(), "public", f), "utf-8"));

test("descendants.json matches the contract", () => {
  const p = descendantsFile.safeParse(read("descendants.json"));
  assert.ok(p.success, p.success ? "" : JSON.stringify(p.error.issues.slice(0, 3)));
});

test("descendants funnel agrees with its own rows", () => {
  const d = descendantsFile.parse(read("descendants.json"));
  const kids = Object.values(d.by_report).flatMap((e) => e.children);
  const lines = kids.filter((c) => c.group === "same_line").flatMap((c) => c.lines);
  const rv = d.funnel.same_line_review;
  assert.equal(rv.confirmed + rv.pending + rv.unsure, lines.filter((l) => l.review !== "rejected").length);
  assert.ok(d.funnel.citing_papers_same_line <= d.funnel.citing_papers_methods_read);
  assert.ok(d.funnel.citing_papers_methods_read <= d.funnel.citing_papers_with_pmcid);
  assert.ok(d.funnel.citing_papers_with_pmcid <= d.funnel.citing_papers);
});

test("literature_trend.json matches the contract, with the current year marked incomplete", () => {
  const p = trendFile.safeParse(read("literature_trend.json"));
  assert.ok(p.success, p.success ? "" : JSON.stringify(p.error.issues.slice(0, 3)));
  for (const s of p.data!.series) {
    for (const pt of s.points) assert.equal(pt.complete, pt.year < p.data!.incomplete_year);
  }
});
