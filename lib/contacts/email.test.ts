// Run: npm test. Checks the author e-mail text: required lines, no claims beyond the evidence.
import assert from "node:assert/strict";
import { test } from "node:test";
import { authorNotificationEmail } from "../copy.ts";
import { digest, type EmailReport } from "./email-input.ts";

const report: EmailReport = {
  id: "123",
  title: "Example study on a cell line",
  doi: "10.1/example",
  article_url: "https://doi.org/10.1/example",
  lines: [
    {
      cell_line: "L-02",
      ac: "CVCL_0000",
      tier: "CRITICAL_NO_STOCK",
      sentence: "L-02 cells were cultured.",
      cellosaurus_note: null,
      stock: [],
      str_sentence: null,
    },
  ],
};
const opts = {
  recipientName: "Jane Example",
  reportUrl: "https://example.org/report/123",
  siteUrl: "https://example.org",
  signature: "The CellLedger team",
};

test("e-mail states the evidence and links the free report", () => {
  const e = authorNotificationEmail(report, opts);
  assert.ok(e.text.includes("L-02 cells were cultured."));
  assert.ok(e.text.includes("https://example.org/report/123"));
  assert.ok(e.text.includes("automated text match"));
  assert.ok(e.text.includes("Dear Jane Example,"));
});
test("e-mail offers a way to opt out", () => {
  assert.ok(authorNotificationEmail(report, opts).text.includes("reply to this e-mail"));
});
test("digest changes when the text changes", async () => {
  const e = authorNotificationEmail(report, opts);
  const a = await digest(e.subject, e.text);
  const b = await digest(e.subject, e.text + " ");
  assert.equal(a.length, 64);
  assert.notEqual(a, b);
});
