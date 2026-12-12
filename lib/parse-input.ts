// Turns what a user pastes into a paper identifier. Pure function, used in the browser.
export type PaperRef =
  | { kind: "doi"; value: string }
  | { kind: "pmid"; value: string }
  | { kind: "ppr"; value: string };

export type ParseResult = { ok: true; ref: PaperRef } | { ok: false; message: string };

const DOI = /(10\.\d{4,9}\/[^\s"<>?#]+)/i;

export function parsePaperInput(input: string): ParseResult {
  const s = input.trim();
  if (!s) return { ok: false, message: "Paste a link, a DOI or a PubMed ID." };

  // Europe PMC preprint ID, e.g. PPR981685 or a europepmc.org/article/PPR/PPR981685 link
  const ppr = s.match(/\b(PPR\d{3,})\b/i);
  if (ppr) return { ok: true, ref: { kind: "ppr", value: ppr[1].toUpperCase() } };

  // PubMed: bare number or pubmed.ncbi.nlm.nih.gov/12345678
  const pm = s.match(/^(?:pmid:?\s*)?(\d{5,9})$/i) || s.match(/pubmed\.ncbi\.nlm\.nih\.gov\/(\d{5,9})/i);
  if (pm) return { ok: true, ref: { kind: "pmid", value: pm[1] } };

  // DOI, bare or inside a doi.org / biorxiv.org / medrxiv.org link
  const m = s.match(DOI);
  if (m) {
    let doi = decodeURIComponent(m[1]);
    // bioRxiv / medRxiv links: .../10.1101/2025.01.02.123456v2.full.pdf -> 10.1101/2025.01.02.123456
    // (bioRxiv also issues DOIs under 10.64898, seen in the scan data)
    if (/(bio|med)rxiv\.org/i.test(s) || /^10\.(1101|64898)\//.test(doi)) doi = doi.replace(/(v\d+)?(\.full(\.pdf|-text)?|\.abstract|\.supplementary-material)?\/?$/i, "");
    doi = doi.replace(/[.,;)\]]+$/, "");
    return { ok: true, ref: { kind: "doi", value: doi.toLowerCase() } };
  }

  return {
    ok: false,
    message: "This does not look like a bioRxiv or medRxiv link, a DOI, or a PubMed ID.",
  };
}
