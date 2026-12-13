// Run: npm test   (node --test, no extra dependency). Uses the committed database, read-only.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { bankLink, buildSearchIndex, exactHits, identityOf, isAuthenticStock, normKey, search, shardFor, type CellLine } from "./cell-search.ts";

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

test("Cellosaurus shards: 2-character prefix, longer where the build split it", () => {
  const split = new Set(["gm", "gm1"]);
  assert.equal(shardFor("a", split), null);
  assert.equal(shardFor("a549", split), "a5");
  assert.equal(shardFor("gm", split), "gm");
  assert.equal(shardFor("gm12878", split), "gm12");
  assert.equal(shardFor("αb", split), "_b");
});

test("bank links follow the template; RIKEN is the Cellosaurus RCB entry; no template, no link", () => {
  const banks = {
    ATCC: { label: "ATCC", name: "", url: "https://www.atcc.org/products/%s" },
    RCB: { label: "RIKEN", name: "", url: "https://cellbank.brc.riken.jp/cell_bank/CellInfo/?cellNo=%s&lang=En" },
    KCB: { label: "KCB", name: "", url: null },
  };
  assert.equal(bankLink(banks, "ATCC", "CCL-185"), "https://www.atcc.org/products/CCL-185");
  assert.equal(bankLink(banks, "RIKEN", "RCB0098"), "https://cellbank.brc.riken.jp/cell_bank/CellInfo/?cellNo=RCB0098&lang=En");
  assert.equal(bankLink(banks, "KCB", "x"), null);
  assert.equal(bankLink(null, "ATCC", "x"), null);
});

test("the committed Cellosaurus extract: A549 is there, not flagged, with bank stocks; flagged lines are not", () => {
  const meta = JSON.parse(readFileSync(new URL("../public/cellosaurus/meta.json", import.meta.url), "utf-8"));
  const split = new Set<string>(meta.split_prefixes);
  const keys = JSON.parse(readFileSync(new URL(`../public/cellosaurus/k/${shardFor("a549", split)}.json`, import.meta.url), "utf-8"));
  assert.ok(keys.some((r: unknown[]) => r[0] === "a549" && r[1] === "CVCL_0023" && r[4] === 0));
  const e = JSON.parse(readFileSync(new URL("../public/cellosaurus/e/23.json", import.meta.url), "utf-8"));
  assert.ok(e.CVCL_0023.cat.some((c: unknown[]) => c[0] === "ATCC" && c[1] === "CCL-185" && c[2] === 0));
  assert.equal(e.CVCL_0023.warn, undefined);
  const smmc = JSON.parse(readFileSync(new URL("../public/cellosaurus/e/34.json", import.meta.url), "utf-8"));
  assert.equal(smmc.CVCL_0534, undefined, "flagged lines live only in cell_lines_db.json");
});

test("non-verifiable identifiers (Oste et al. 2024) resolve to their own entry, never to a Cellosaurus record", async () => {
  const { cellosaurusUrl, lineRefText, NV_SOURCE_URL, usageAdvice } = await import("./copy.ts");
  for (const q of ["MGC-823", "mgc823", "HGC-7901", "HGC 803", "BSG-803"]) {
    const h = one(q);
    assert.equal(h.line.tier, "NON_VERIFIABLE", q);
    assert.ok(h.line.ac.startsWith("NV_"), q);
    assert.equal(cellosaurusUrl(h.line.ac), NV_SOURCE_URL);
    assert.ok(!lineRefText(h.line.ac).includes("cellosaurus.org"));
    assert.ok(usageAdvice("NON_VERIFIABLE", { name: h.line.name, claimed: null, actual: null, stock: null }).invalid.length > 0);
  }
  // Names Cellosaurus already lists as misspellings stay on their ICLAC Table 1 line (no second entry).
  assert.equal(one("BGC-803").line.name, "MGC-803");
  assert.equal(one("BSG-823").line.name, "BGC-823");
});
