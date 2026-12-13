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

test("reads the DOI inside publisher links (the link itself is never fetched)", () => {
  const cases: [string, string][] = [
    ["https://onlinelibrary.wiley.com/doi/full/10.1002/hed.70576", "10.1002/hed.70576"],
    ["https://onlinelibrary.wiley.com/doi/epdf/10.1002/hed.70576", "10.1002/hed.70576"],
    ["https://link.springer.com/article/10.1186/s41073-025-00170-2", "10.1186/s41073-025-00170-2"],
    ["https://www.frontiersin.org/journals/immunology/articles/10.3389/fimmu.2026.1838349/full", "10.3389/fimmu.2026.1838349"],
    ["https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0186281&type=printable", "10.1371/journal.pone.0186281"],
    ["https://www.pnas.org/doi/10.1073/pnas.2300000120", "10.1073/pnas.2300000120"],
    ["https://doi.org/10.1038%2Fnature12373", "10.1038/nature12373"],
    ["https://www.nature.com/articles/nature12373", "10.1038/nature12373"],
    ["https://www.nature.com/articles/s41467-024-12345-6", "10.1038/s41467-024-12345-6"],
    ["https://www.biorxiv.org/content/10.64898/2026.11.25.769362v1.full", "10.64898/2026.11.25.769362"],
    ["https://www.biorxiv.org/content/10.64898/2026.08.08.743502v2.full-text", "10.64898/2026.08.08.743502"],
    ["https://www.medrxiv.org/content/10.1101/2025.01.15.25320600v1.full.pdf", "10.1101/2025.01.15.25320600"],
    ["https://evil.example.com/10.1101/2025.01.02.123456", "10.1101/2025.01.02.123456"],
    ["doi:10.1038/NATURE12373", "10.1038/nature12373"],
    ["DOI: 10.1038/nature12373.", "10.1038/nature12373"],
  ];
  for (const [input, doi] of cases) assert.deepEqual(ok(input), { kind: "doi", value: doi }, input);
});

test("reads Europe PMC and PubMed links", () => {
  assert.deepEqual(ok("https://europepmc.org/article/MED/39000000"), { kind: "pmid", value: "39000000" });
  assert.deepEqual(ok("https://europepmc.org/abstract/MED/39000000"), { kind: "pmid", value: "39000000" });
  assert.deepEqual(ok("https://europepmc.org/article/PMC/PMC4221854"), { kind: "pmcid", value: "PMC4221854" });
  assert.deepEqual(ok("https://www.ncbi.nlm.nih.gov/pmc/articles/PMC4221854/"), { kind: "pmcid", value: "PMC4221854" });
  assert.deepEqual(ok("https://www.ncbi.nlm.nih.gov/pubmed/39000000"), { kind: "pmid", value: "39000000" });
  assert.deepEqual(ok("PMID 39000000"), { kind: "pmid", value: "39000000" });
  assert.deepEqual(ok("pmcid: 4221854"), { kind: "pmcid", value: "PMC4221854" });
});

test("a link without a DOI gets a message that says what to paste", () => {
  for (const s of [
    "https://www.sciencedirect.com/science/article/pii/S0092867424000001",
    "https://www.mdpi.com/1422-0067/25/13/6888",
    "https://scholar.google.com/scholar?q=cell+lines",
  ]) {
    const r = parsePaperInput(s);
    assert.ok(!r.ok && /DOI/.test(r.message), s);
  }
  const r = parsePaperInput("https://biorxiv.org/cgi/content/short/2026.11.25.769362v1");
  assert.ok(!r.ok && /bioRxiv/.test(r.message));
});

test("refuses odd schemes, credentials, local addresses", () => {
  bad("javascript:alert(1)");
  bad("file:///etc/passwd");
  bad("ftp://doi.org/10.1101/2025.01.02.123456");
  bad("https://user:pw@doi.org/10.1101/2025.01.02.123456");
  bad("http://169.254.169.254/latest/meta-data");
  bad("http://localhost/10.1101/2025.01.02.123456");
  bad("http://127.0.0.1/10.1101/2025.01.02.123456");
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
