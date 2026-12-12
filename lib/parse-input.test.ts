import assert from "node:assert/strict";
import { test } from "node:test";
import { parsePaperInput } from "./parse-input.ts";

const ok = (s: string) => {
  const r = parsePaperInput(s);
  assert.ok(r.ok, s);
  return r.ref;
};
const bad = (s: string) => assert.equal(parsePaperInput(s).ok, false, s);

test("accepts DOI, PMID, PMCID and preprint ids", () => {
  assert.deepEqual(ok("10.1186/s43556-026-00700-4"), { kind: "doi", value: "10.1186/s43556-026-00700-4" });
  assert.deepEqual(ok("https://doi.org/10.1016/J.CRMETH.2025.100966"), { kind: "doi", value: "10.1016/j.crmeth.2025.100966" });
  assert.deepEqual(ok("PMID: 42851861"), { kind: "pmid", value: "42851861" });
  assert.deepEqual(ok("https://pubmed.ncbi.nlm.nih.gov/42851861/"), { kind: "pmid", value: "42851861" });
  assert.deepEqual(ok("https://pmc.ncbi.nlm.nih.gov/articles/PMC13830425/"), { kind: "pmcid", value: "PMC13830425" });
  assert.deepEqual(ok("https://europepmc.org/article/PPR/PPR981685"), { kind: "ppr", value: "PPR981685" });
});

test("strips bioRxiv / medRxiv link suffixes", () => {
  assert.deepEqual(ok("https://www.biorxiv.org/content/10.1101/2025.01.02.123456v2.full.pdf"), { kind: "doi", value: "10.1101/2025.01.02.123456" });
  assert.deepEqual(ok("biorxiv.org/content/10.1101/2025.01.02.123456v1"), { kind: "doi", value: "10.1101/2025.01.02.123456" });
});

test("refuses links from other sites, odd schemes, credentials", () => {
  bad("https://evil.example.com/10.1101/2025.01.02.123456");
  bad("https://doi.org.evil.com/10.1101/2025.01.02.123456");
  bad("javascript:alert(1)");
  bad("file:///etc/passwd");
  bad("ftp://doi.org/10.1101/2025.01.02.123456");
  bad("https://user:pw@doi.org/10.1101/2025.01.02.123456");
  bad("http://169.254.169.254/latest/meta-data");
  bad("evil.com/10.1101/2025.01.02.123456");
});

test("refuses empty, oversized, control characters, garbage", () => {
  bad("");
  bad("   ");
  bad("a".repeat(500));
  bad("10.1101/2025.01.02.123456\u0000");
  bad("hello world");
  bad("123");
  bad('10.1101/abc"def');
});
