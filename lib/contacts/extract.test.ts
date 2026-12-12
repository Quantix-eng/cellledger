// Run: npm test. Fixtures are written inline with fictitious addresses (example.org): no real
// author data in the repo.
import assert from "node:assert/strict";
import { test } from "node:test";
import { extractCandidates, frontMatter, isEmail } from "./extract.ts";

const wrap = (front: string, body = "<body><p>Contact lab@example.org about cells.</p></body>") =>
  `<?xml version="1.0"?><article><front><article-meta>${front}</article-meta></front>${body}</article>`;

test("contrib with corresp=yes and its own email comes first, with the author name", () => {
  const xml = wrap(`<contrib-group>
    <contrib contrib-type="author"><name><surname>Martin</surname><given-names>Anna</given-names></name></contrib>
    <contrib contrib-type="author" corresp="yes"><name><surname>Dupont</surname><given-names>Jean</given-names></name>
      <email>j.dupont@example.org</email></contrib>
  </contrib-group>`);
  assert.deepEqual(extractCandidates(xml), [{ email: "j.dupont@example.org", name: "Jean Dupont", source: "corresponding_author" }]);
});

test("xref to a <corresp> note with one address is attributed to that author", () => {
  const xml = wrap(`<contrib-group>
    <contrib contrib-type="author"><name><surname>Li</surname><given-names>Wei</given-names></name><xref ref-type="corresp" rid="cor1">*</xref></contrib>
  </contrib-group>
  <author-notes><corresp id="cor1">* Correspondence: <email>wei.li@example.org</email></corresp></author-notes>`);
  assert.deepEqual(extractCandidates(xml), [{ email: "wei.li@example.org", name: "Wei Li", source: "corresponding_note" }]);
});

test("a note with two addresses is kept unattributed, in order", () => {
  const xml = wrap(`<contrib contrib-type="author" corresp="yes"><name><surname>A</surname><given-names>B</given-names></name><xref ref-type="corresp" rid="c1"/></contrib>
  <author-notes><corresp id="c1">Emails: x@example.org (X), y@example.org (Y).</corresp></author-notes>`);
  const c = extractCandidates(xml);
  assert.deepEqual(c.map((x) => [x.email, x.name, x.source]), [
    ["x@example.org", null, "corresponding_note"],
    ["y@example.org", null, "corresponding_note"],
  ]);
});

test("address only in the front matter text is found; the body is never read", () => {
  const xml = wrap(`<author-notes><fn><p>Address correspondence to: prof&#x00040;example.org.</p></fn></author-notes>`);
  assert.deepEqual(extractCandidates(xml), [{ email: "prof@example.org", name: null, source: "author_notes" }]);
});

test("no address at all gives an empty list", () => {
  assert.deepEqual(extractCandidates(wrap(`<title-group><article-title>T</article-title></title-group>`)), []);
});

test("editors are skipped; a non-corresponding author's email ranks below the corresponding one", () => {
  const xml = wrap(`<contrib contrib-type="editor"><name><surname>Ed</surname></name><email>ed@example.org</email></contrib>
    <contrib contrib-type="author"><name><surname>Plain</surname></name><email>plain@example.org</email></contrib>
    <contrib contrib-type="author" corresp="yes"><name><surname>Lead</surname></name><email>LEAD@example.org</email></contrib>`);
  const c = extractCandidates(xml);
  assert.deepEqual(c.map((x) => x.email), ["LEAD@example.org", "plain@example.org", "ed@example.org"]);
  assert.equal(c[2].source, "front_text"); // the editor's address still appears in the text, ranked last
});

test("preprint XML without <front>: everything before <body> is the front matter", () => {
  const xml = `<article><article-meta><contrib corresp="yes"><name><surname>P</surname></name><email>p@example.org</email></contrib></article-meta><body>q@example.org</body></article>`;
  assert.ok(!frontMatter(xml).includes("q@example.org"));
  assert.deepEqual(extractCandidates(xml).map((x) => x.email), ["p@example.org"]);
});

test("Europe PMC contributor-info block after the body gives named candidates", () => {
  const xml = wrap(`<title-group/>`, `<body><p>Text x@example.org.</p></body><back><sec id="ci" sec-type="contrib-info"><title>Contributor Information</title><p>Yi Chen, Email: yi.chen@example.org</p><p>Ana Ruiz, Email: ana@example.org</p></sec></back>`);
  assert.deepEqual(extractCandidates(xml), [
    { email: "yi.chen@example.org", name: "Yi Chen", source: "contributor_info" },
    { email: "ana@example.org", name: "Ana Ruiz", source: "contributor_info" },
  ]);
});

test("isEmail", () => {
  assert.ok(isEmail("a.b+c@sub.example.org"));
  assert.ok(!isEmail("a@b"));
  assert.ok(!isEmail("not an email"));
});
