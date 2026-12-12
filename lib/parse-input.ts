// Turns what a user pastes into a paper identifier. Pure function, used in the browser AND on the server
// (app/api/audit re-parses the raw input: the browser is never trusted).
// A link is never fetched: only the identifier inside it is used, and only links from known
// scholarly sites are accepted, so this cannot be turned into a request to an arbitrary address.
export type PaperRef =
  | { kind: "doi"; value: string }
  | { kind: "pmid"; value: string }
  | { kind: "pmcid"; value: string }
  | { kind: "ppr"; value: string };

export type ParseResult = { ok: true; ref: PaperRef } | { ok: false; message: string };

export const MAX_INPUT_LENGTH = 400;

const DOI = /(10\.\d{4,9}\/[^\s"<>?#]+)/i;

// Hosts whose links are accepted (exact name or a sub-domain of it).
const ALLOWED_HOSTS = [
  "doi.org",
  "biorxiv.org",
  "medrxiv.org",
  "pubmed.ncbi.nlm.nih.gov",
  "pmc.ncbi.nlm.nih.gov",
  "ncbi.nlm.nih.gov",
  "europepmc.org",
  "ebi.ac.uk",
];

const hostAllowed = (host: string) => ALLOWED_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));

const BAD_LINK = "This link is not from a supported site. Use a DOI, a PubMed or PMC link, or a bioRxiv / medRxiv link.";

export function parsePaperInput(input: string): ParseResult {
  const s = input.trim();
  if (!s) return { ok: false, message: "Paste a link, a DOI or a PubMed ID." };
  if (s.length > MAX_INPUT_LENGTH) return { ok: false, message: "This text is too long to be a link or an identifier." };
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(s)) return { ok: false, message: "This text contains characters that are not allowed." };

  if (/["'<>\\`]/.test(s)) return { ok: false, message: "This text contains characters that are not allowed." };

  // A link: check the site first. Anything with a scheme must be http(s) from a scholarly host.
  if (/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^(doi|pmid|pmc|pmcid):/i.test(s)) {
    let url: URL;
    try {
      url = new URL(s);
    } catch {
      return { ok: false, message: "This link is not valid." };
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") return { ok: false, message: BAD_LINK };
    if (url.username || url.password) return { ok: false, message: BAD_LINK };
    if (!hostAllowed(url.hostname.toLowerCase())) return { ok: false, message: BAD_LINK };
  } else if (/^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+\//i.test(s) && !/^10\./.test(s)) {
    // "biorxiv.org/content/..." pasted without the scheme
    const host = s.split("/")[0].toLowerCase().replace(/^www\./, "");
    if (!hostAllowed(host)) return { ok: false, message: BAD_LINK };
  }

  // Europe PMC preprint ID, e.g. PPR981685 or a europepmc.org/article/PPR/PPR981685 link
  const ppr = s.match(/\b(PPR\d{3,})\b/i);
  if (ppr) return { ok: true, ref: { kind: "ppr", value: ppr[1].toUpperCase() } };

  // PMC article: PMC1234567, or a link to /pmc/articles/PMC1234567
  const pmc = s.match(/\b(PMC\d{4,9})\b/i);
  if (pmc && !DOI.test(s)) return { ok: true, ref: { kind: "pmcid", value: pmc[1].toUpperCase() } };

  // PubMed: bare number or pubmed.ncbi.nlm.nih.gov/12345678
  const pm = s.match(/^(?:pmid:?\s*)?(\d{5,9})$/i) || s.match(/pubmed\.ncbi\.nlm\.nih\.gov\/(\d{5,9})/i);
  if (pm) return { ok: true, ref: { kind: "pmid", value: pm[1] } };

  // DOI, bare or inside a doi.org / biorxiv.org / medrxiv.org link
  const m = s.match(DOI);
  if (m) {
    let doi: string;
    try {
      doi = decodeURIComponent(m[1]);
    } catch {
      return { ok: false, message: "This DOI is not valid." };
    }
    // bioRxiv / medRxiv links: .../10.1101/2025.01.02.123456v2.full.pdf -> 10.1101/2025.01.02.123456
    // (bioRxiv also issues DOIs under 10.64898, seen in the scan data)
    if (/(bio|med)rxiv\.org/i.test(s) || /^10\.(1101|64898)\//.test(doi)) doi = doi.replace(/(v\d+)?(\.full(\.pdf|-text)?|\.abstract|\.supplementary-material)?\/?$/i, "");
    doi = doi.replace(/[.,;)\]]+$/, "");
    if (!/^10\.\d{4,9}\/[^\s"\\]{1,200}$/.test(doi)) return { ok: false, message: "This DOI is not valid." };
    return { ok: true, ref: { kind: "doi", value: doi.toLowerCase() } };
  }

  return {
    ok: false,
    message: "This does not look like a bioRxiv or medRxiv link, a DOI, or a PubMed ID.",
  };
}
