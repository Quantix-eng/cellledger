// Run: npm test   (node --test, no extra dependency)
import assert from "node:assert/strict";
import { test } from "node:test";
import { methodsFromText, pageText, wordCount } from "./pdf-methods.ts";

test("extracts the section between the Methods heading and the next heading", () => {
  const t = "Introduction\nBla.\n\nMaterials and Methods\nHeLa cells were cultured.\n\nSTR profiling was done.\n\nResults\nIt worked.";
  const b = methodsFromText(t);
  assert.deepEqual(b.map((x) => x.text), ["HeLa cells were cultured.", "STR profiling was done."]);
  assert.equal(b[0].section, "Methods");
});

test("numbered headings and the last Methods heading win (table of contents)", () => {
  const t = "Contents\n2. Methods\n3. Results\n\nAbstract\nx\n2. Methods\nL-02 cells.\n3. Results\ny";
  assert.deepEqual(methodsFromText(t).map((x) => x.text), ["L-02 cells."]);
});

test("a heading inside a sentence is not a heading", () => {
  assert.deepEqual(methodsFromText("We describe the methods used below.\nResults\nz"), []);
});

test("no blank lines: the chunk is re-joined into one paragraph", () => {
  const b = methodsFromText("Methods\nline one\nline two\nDiscussion\n");
  assert.deepEqual(b.map((x) => x.text), ["line one line two"]);
});

test("runs to the end when no closing heading", () => {
  assert.equal(methodsFromText("STAR Methods\nBT-20 cells.").length, 1);
});

test("pageText joins fragments, breaks lines and paragraphs", () => {
  const it = (str: string, y: number, hasEOL = false) => ({ str, x: 0, y, height: 10, hasEOL });
  const txt = pageText([
    it("Materials", 700), it("and Methods", 700, true), it("", 700, true),
    it("HeLa cells were", 670), it("cultured.", 670, true),
    it("Cells were", 658, true),
    it("seeded in", 646, true),
    it("6-well plates.", 634, true),
    it("Results", 600, true),
  ]);
  assert.equal(txt, "Materials and Methods\n\nHeLa cells were cultured.\nCells were\nseeded in\n6-well plates.\n\nResults");
  assert.equal(wordCount(methodsFromText(txt)), 10);
});

test("pageText glues a ligature fragment but keeps real word gaps", () => {
  const txt = pageText([
    { str: "STR", x: 0, y: 100, width: 20, height: 10 },
    { str: "pro", x: 24, y: 100, width: 15, height: 10 },
    { str: "fi", x: 39, y: 100, width: 6, height: 10 },
    { str: "ling", x: 45, y: 100, width: 18, height: 10, hasEOL: true },
  ]);
  assert.equal(txt, "STR profiling");
});

// Same cases as tests/test_pdf_methods.py: the browser and the server must cut the same Methods section.
import { readFileSync } from "node:fs";
import { stripLineNumbers } from "./pdf-methods.ts";

const shared = JSON.parse(readFileSync(new URL("../tests/fixtures/pdf_methods_cases.json", import.meta.url), "utf8")) as {
  cases: { name: string; text: string; expected: string[] }[];
};

test("shared cases with the Python extractor (line numbers, headings)", () => {
  for (const c of shared.cases) assert.deepEqual(methodsFromText(c.text).map((b) => b.text), c.expected, c.name);
});

test("line numbers are removed only when the whole text is numbered", () => {
  const short = "Methods\n12 cells\n13 more\nResults";
  assert.equal(stripLineNumbers(short), short);
  const pages = [...Array.from({ length: 15 }, (_, i) => `${i + 1} line text`), ...Array.from({ length: 15 }, (_, i) => `${i + 1} line text`)];
  assert.ok(stripLineNumbers(pages.join("\n")).split("\n").every((l) => l === "line text"));
});
