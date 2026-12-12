// Finds who to write to in a paper's JATS XML (Europe PMC fullTextXML). Pure function: no network,
// tested in extract.test.ts. Regex-based on purpose: JATS front matter is regular enough, and this
// avoids an XML dependency in a serverless function. Only the front matter and Europe PMC's
// "Contributor Information" block are read, never the article text itself.

export type CandidateSource =
  | "corresponding_author" // <contrib corresp="yes"> with its own <email>
  | "corresponding_note" // <corresp> note (often linked from the contrib by an xref)
  | "contributor_info" // Europe PMC "Contributor Information" block (<sec sec-type="contrib-info">)
  | "author_notes" // <author-notes> without a <corresp> element
  | "author" // a non-corresponding author's <email>
  | "front_text"; // an address written in the front matter text

export type Candidate = { email: string; name: string | null; source: CandidateSource };

const RANK: CandidateSource[] = ["corresponding_author", "corresponding_note", "contributor_info", "author_notes", "author", "front_text"];

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
const EMAIL_EXACT = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/;

export const isEmail = (s: string) => EMAIL_EXACT.test(s) && s.length <= 254;

function decode(s: string) {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

const text = (xml: string) => decode(xml.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

function emailsIn(fragment: string): string[] {
  const tagged = [...fragment.matchAll(/<email\b[^>]*>([\s\S]*?)<\/email>/g)].map((m) => text(m[1]));
  const loose = text(fragment).match(EMAIL) ?? [];
  // Trailing dots come from sentences ("... at x@y.org.").
  const all = [...tagged, ...loose].map((e) => e.replace(/\.+$/, "")).filter(isEmail);
  return all.filter((e, i) => all.findIndex((x) => x.toLowerCase() === e.toLowerCase()) === i);
}

function personName(contrib: string): string | null {
  const given = contrib.match(/<given-names\b[^>]*>([\s\S]*?)<\/given-names>/)?.[1];
  const surname = contrib.match(/<surname\b[^>]*>([\s\S]*?)<\/surname>/)?.[1];
  const full = [given, surname].filter(Boolean).map((x) => text(x!)).join(" ").trim();
  if (full) return full;
  const plain = contrib.match(/<string-name\b[^>]*>([\s\S]*?)<\/string-name>/)?.[1];
  return plain ? text(plain) || null : null;
}

/** The front matter: <front> for journal articles; for some preprints, everything before <body>. */
export function frontMatter(xml: string) {
  const front = xml.match(/<front\b[\s\S]*?<\/front>/)?.[0];
  if (front) return front;
  const body = xml.search(/<body\b/);
  return body > 0 ? xml.slice(0, body) : xml.slice(0, 20000);
}

/** Best contact first. Deduplicated by address (case-insensitive), keeping the best source. */
export function extractCandidates(xml: string): Candidate[] {
  const front = frontMatter(xml);
  const found: Candidate[] = [];
  const add = (email: string, name: string | null, source: CandidateSource) => found.push({ email, name, source });

  // Corresponding notes by id, so a contrib's <xref ref-type="corresp" rid="..."> can be resolved.
  const notes = [...front.matchAll(/<corresp\b([^>]*)>([\s\S]*?)<\/corresp>/g)].map((m) => ({
    id: m[1].match(/\bid="([^"]+)"/)?.[1] ?? null,
    emails: emailsIn(m[2]),
  }));
  const named = new Set<string>();

  for (const m of front.matchAll(/<contrib\b([^>]*)>([\s\S]*?)<\/contrib>/g)) {
    const [, attrs, inner] = m;
    if (/contrib-type="(?!author)[^"]*"/.test(attrs)) continue; // editors, reviewers
    const name = personName(inner);
    const rids = [...inner.matchAll(/<xref\b[^>]*ref-type="corresp"[^>]*>/g)].flatMap(
      (x) => x[0].match(/\brid="([^"]+)"/)?.[1]?.split(/\s+/) ?? [],
    );
    const isCorresp = /\bcorresp="yes"/.test(attrs) || rids.length > 0;
    const own = emailsIn(inner);
    for (const e of own) add(e, name, isCorresp ? "corresponding_author" : "author");
    // A linked note with a single address can be attributed to this author.
    for (const rid of rids) {
      const note = notes.find((n) => n.id === rid);
      if (note?.emails.length === 1 && own.length === 0) {
        add(note.emails[0], name, "corresponding_note");
        named.add(note.emails[0].toLowerCase());
      }
    }
  }
  for (const n of notes) for (const e of n.emails) if (!named.has(e.toLowerCase())) add(e, null, "corresponding_note");

  // Europe PMC appends "Contributor Information" (Springer Nature papers among others): one <p> per
  // person, "Name, Email: address". It lists the corresponding authors in the cases measured.
  for (const sec of xml.matchAll(/<sec\b[^>]*sec-type="contrib-info"[^>]*>([\s\S]*?)<\/sec>/g)) {
    for (const p of sec[1].matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g)) {
      const name = text(p[1]).split(/,\s*E-?mail\s*:/i)[0]?.trim() || null;
      for (const e of emailsIn(p[1])) add(e, name && !name.includes("@") ? name : null, "contributor_info");
    }
  }

  for (const m of front.matchAll(/<author-notes\b[^>]*>([\s\S]*?)<\/author-notes>/g)) {
    for (const e of emailsIn(m[1])) add(e, null, "author_notes");
  }
  for (const e of emailsIn(front)) add(e, null, "front_text");

  const best = new Map<string, Candidate>();
  for (const c of found) {
    const key = c.email.toLowerCase();
    const prev = best.get(key);
    if (!prev || RANK.indexOf(c.source) < RANK.indexOf(prev.source) || (!prev.name && c.name && prev.source === c.source)) {
      best.set(key, { ...c, name: c.name ?? prev?.name ?? null });
    }
  }
  return [...best.values()].sort((a, b) => RANK.indexOf(a.source) - RANK.indexOf(b.source));
}
