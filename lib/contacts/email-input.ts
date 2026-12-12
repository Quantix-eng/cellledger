// The part of a report an author e-mail is built from. Pure (no server-only): the send route builds
// it from public/reports.json, and the confirmation dialog renders the very same text from it.
import type { Report, Tier } from "@/lib/schemas";

export type EmailLine = {
  cell_line: string;
  ac: string;
  tier: Tier;
  sentence: string | null; // first Methods sentence where the line is used (not criticised)
  cellosaurus_note: string | null; // the Cellosaurus curators' own "Problematic cell line" sentence
  stock: string[]; // "ATCC (HTB-19)": bank + catalogue number only, never invented
  str_sentence: string | null;
};

export type EmailReport = {
  id: string;
  title: string;
  doi: string | null;
  article_url: string | null;
  lines: EmailLine[];
};

const MAX_SENTENCE = 400;
const clip = (s: string) => (s.length > MAX_SENTENCE ? `${s.slice(0, MAX_SENTENCE - 1).trimEnd()}…` : s);
const plain = (s: string | null | undefined) => (s ?? "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

export function toEmailReport(r: Report): EmailReport {
  const counted = r.findings.filter((f) => f.severity !== "info");
  return {
    id: r.id,
    title: plain(r.title) || "your paper",
    doi: r.doi ?? null,
    article_url: r.doi ? `https://doi.org/${r.doi}` : r.url ?? null,
    lines: counted.map((f) => {
      const ev = f.evidence.find((e) => !e.criticism_context) ?? f.evidence[0];
      return {
        cell_line: f.cell_line,
        ac: f.ac,
        tier: f.tier,
        sentence: ev ? clip(plain(ev.sentence)) : null,
        cellosaurus_note: f.cellosaurus_evidence ? clip(plain(f.cellosaurus_evidence)) : null,
        stock: (f.authentic_stock ?? []).filter((s) => s.bank && s.id).map((s) => `${s.bank} (${s.id})`),
        str_sentence: f.str_claim ? clip(plain(f.str_claim.sentence)) : null,
      };
    }),
  };
}

/** Same digest on the server and in the browser: proves the sent text is the previewed text. */
export async function digest(subject: string, text: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${subject}\n\n${text}`)));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** A person's name as it may appear in the greeting, or null (then "Dear authors"). */
export function cleanName(name: string | null | undefined) {
  const n = (name ?? "").replace(/\s+/g, " ").trim();
  return n && n.length <= 80 && /^[\p{L}\p{M}' .-]+$/u.test(n) ? n : null;
}
