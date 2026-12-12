// Run: npm test   (node --test, no extra dependency). Uses the committed database, read-only.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { buildSearchIndex, exactHits, identityOf, isAuthenticStock, normKey, search, type CellLine } from "./cell-search.ts";

// Same mapping as lib/cell-lines.ts (server-only, so not importable here), reduced to what search needs.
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
const one = (q: string) => {
  const h = exactHits(ix, q);
  assert.equal(h.length, 1, `${q}: ${h.map((x) => x.line.name).join(", ")}`);
  return h[0];
};

test("normalises case, spaces, hyphens, underscores and full-width characters", () => {
  assert.equal(normKey("SMMC-7721"), normKey("smmc 7721"));
  assert.equal(normKey("CVCL＿0534"), "cvcl0534");
});

test("the three quick examples resolve as labelled", () => {
  assert.equal(one("SMMC-7721").line.tier, "CRITICAL_NO_STOCK");
  assert.equal(one("BT-20").line.tier, "ACTIONABLE_REPLACEMENT");
  assert.equal(exactHits(ix, "A549").length, 0, "A549 must stay 'not listed'");
});

test("synonym, accession and catalogue numbers find the line", () => {
  assert.equal(one("smmc7721").line.ac, "CVCL_0534");
  assert.equal(one("CVCL_0534").line.name, "SMMC-7721");
  const h = one("ATCC HTB-19");
  assert.equal(h.line.name, "BT-20");
  assert.equal(h.via.kind, "catalogue");
  assert.ok(isAuthenticStock(h.line, h.via));
  const old = one("CRL-7912");
  assert.equal(old.via.discontinued, true);
  assert.ok(!isAuthenticStock(old.line, old.via));
});

test("suggestions rank an exact name first and prefixes before substrings", () => {
  const s = search(ix, "SMMC");
  assert.ok(s.length > 0 && s[0].line.name.startsWith("SMMC"));
  assert.equal(search(ix, "BT-20")[0].line.name, "BT-20");
  assert.deepEqual(search(ix, "   "), []);
});

test("identity: ICLAC facts, short forms for sentences", () => {
  const smmc = identityOf(one("SMMC-7721").line);
  assert.equal(smmc.source, "iclac");
  assert.equal(smmc.claimedShort, "hepatocellular carcinoma");
  assert.equal(smmc.actualShort, "HeLa, cervical adenocarcinoma");
  assert.equal(smmc.contaminant?.ac, "CVCL_0030");
  const bt = identityOf(one("BT-20").line);
  assert.equal(bt.claimed, "Human · Breast carcinoma");
});

test("identity: Cellosaurus-only lines fall back to the comment, never to a guess", () => {
  for (const l of lines.filter((x) => x.tier === "CELLOSAURUS_CONTAMINATED")) {
    const id = identityOf(l);
    assert.notEqual(id.source, "iclac");
    if (id.source === "none") assert.equal(id.claimed, null);
  }
});
