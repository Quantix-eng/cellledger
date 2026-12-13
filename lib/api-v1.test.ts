// Run: npm test. The public API contract (lib/api-v1.ts) on the committed data, read-only.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { cellPayload, paperPayload } from "./api-v1.ts";
import { buildSearchIndex, exactHits, search, type CellLine } from "./cell-search.ts";
import { reportsFile } from "./schemas.ts";

const site = "https://example.org";
const reports = reportsFile.parse(JSON.parse(readFileSync(new URL("../public/reports.json", import.meta.url), "utf-8")));
const db = JSON.parse(readFileSync(new URL("../data/cell_lines_db.json", import.meta.url), "utf-8"));
const lines: CellLine[] = db.cell_lines.map((l: any) => ({
  ...l,
  species: l.species.map((s: any) => s.label),
  disease: l.disease.map((d: any) => d.label),
  iclac: l.iclac_facts,
  homonyms_outside: [],
  homonyms_inside: [],
  exposure: null,
}));
const ix = buildSearchIndex(lines);

test("paper payload: verdict, findings with sources, caveats and report link", () => {
  const rep = reports.reports.find((r) => r.findings.some((f) => f.severity !== "info"))!;
  const p = paperPayload(rep, { siteUrl: site, precision: { k: 35, n: 38, rate: 0.92, wilson95: [0.79, 0.97] }, existing: true });
  assert.equal(p.kind, "paper");
  assert.equal(p.report.url, `${site}/report/${encodeURIComponent(rep.id)}`);
  assert.equal(p.report.origin.human_reviewed, false);
  assert.ok(p.verdict.counted_findings > 0);
  assert.match(p.verdict.headline, /named in the Methods/);
  for (const f of p.findings) {
    assert.ok(f.tier_label.length > 0);
    assert.match(f.record_url, /^https:\/\//);
  }
  assert.ok(p.caveats.some((c) => /not proof/.test(c)));
  assert.match(p.sources.attribution, /CC BY-NC-ND 4\.0/);
  assert.equal(p.measured_precision?.n, 38);
});

test("paper payload: STR flag carries the honest label, never 'impossible' alone", () => {
  const rep = reports.reports.find((r) => r.findings.some((f) => f.flags.includes("IMPOSSIBLE_STR_CLAIM")));
  if (!rep) return;
  const f = paperPayload(rep, { siteUrl: site, precision: null, existing: true }).findings.find((x) =>
    x.flags.some((fl) => fl.code === "IMPOSSIBLE_STR_CLAIM"),
  )!;
  assert.match(f.flags.find((fl) => fl.code === "IMPOSSIBLE_STR_CLAIM")!.label, /^Contradiction to verify/);
});

test("cell payload: flagged, with stock; not listed, with the authentication caveat", () => {
  const bt = cellPayload("BT-20", exactHits(ix, "BT-20"), [], { siteUrl: site });
  assert.equal(bt.status, "flagged");
  assert.equal(bt.matches[0].tier, "ACTIONABLE_REPLACEMENT");
  assert.ok(bt.matches[0].authentic_stock.length > 0);
  const smmc = cellPayload("SMMC-7721", exactHits(ix, "SMMC-7721"), [], { siteUrl: site });
  assert.equal(smmc.matches[0].tier, "CRITICAL_NO_STOCK");
  assert.ok(smmc.matches[0].actual_identity);
  const a549 = cellPayload("A549", exactHits(ix, "A549"), search(ix, "A549", 5), { siteUrl: site });
  assert.equal(a549.status, "not_listed");
  assert.match(a549.note!, /not an authentication/);
  assert.equal(a549.check_url, `${site}/cell-line-check?q=A549`);
});
