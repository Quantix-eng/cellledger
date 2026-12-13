// Turns what a user pastes into a paper identifier. Pure function, used in the browser AND on the server
// (app/api/audit re-parses the raw input: the browser is never trusted).
// A link is NEVER fetched: only the identifier written inside it is read. That is why a link from any
// https site is accepted when it contains a DOI (publisher pages: Wiley, Springer, Frontiers, PLOS...):
// the server only ever contacts NCBI PMC and Europe PMC with that identifier (user decision 2026-12-13).
export type PaperRef =
  | { kind: "doi"; value: string }
  | { kind: "pmid"; value: string }
  | { kind: "pmcid"; value: string }
  | { kind: "ppr"; value: string };

export type ParseResult = { ok: true; ref: PaperRef } | { ok: false; message: string };

export const MAX_INPUT_LENGTH = 400;

// A DOI inside free text or a URL. In a URL it stops at "?", "#" and "&" (query separators).
const DOI_IN_TEXT = /(10\.\d{4,9}\/[^\s"<>?#]+)/i;
const DOI_IN_URL = /(10\.\d{4,9}\/[^\s"<>?#&]+)/i;
const VALID_DOI = /^10\.\d{4,9}\/[^\s"\\]{1,200}$/;

// What publisher and preprint sites append after the DOI in their links.
const PUBLISHER_SUFFIX = /\/(full|abstract|pdf|epdf|pdfdirect|html|fulltext|meta|figures|references|tables|suppl|supplementary|info|metrics|text)(\/.*)?$/i;

const NO_DOI_IN_LINK =
  "This link does not contain a DOI, so CellLedger cannot tell which paper it is. Open the paper, copy its DOI (it starts with 10.) or its PubMed ID, and paste it here.";
const BAD_LINK = "Only web links (https://...) can be used. Paste the paper's DOI, PubMed ID or its link.";

function decodeSafe(s: string) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

function cleanDoi(raw: string, fromPreprintSite: boolean, inUrl: boolean): string | null {
  let doi = decodeSafe(raw);
  if (inUrl) doi = doi.replace(PUBLISHER_SUFFIX, "");
  // bioRxiv / medRxiv: .../10.1101/2025.01.02.123456v2.full.pdf -> 10.1101/2025.01.02.123456
  // (bioRxiv also issues DOIs under 10.64898)
  if (fromPreprintSite || /^10\.(1101|64898)\//.test(doi)) {
    doi = doi.replace(/(v\d+)?(\.full(\.pdf|-text)?|\.abstract|\.supplementary-material|\.article-info|\.article-metrics)?\/?$/i, "");
  }
  doi = doi.replace(/\.pdf$/i, "").replace(/[/.,;:)\]]+$/, "");
  return VALID_DOI.test(doi) ? doi.toLowerCase() : null;
}

/** Identifier written inside a link. null = the link names no paper we can read. */
function fromUrl(url: URL): ParseResult {
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const path = decodeSafe(url.pathname);
  const full = decodeSafe(url.pathname + url.search);

  // Europe PMC: /article/MED/123, /abstract/MED/123, /article/PMC/PMC123, /article/PPR/PPR123
  const epmc = /(^|\.)europepmc\.org$/.test(host) ? path.match(/\/(?:article|abstract)\/(MED|PMC|PPR)\/((?:PMC|PPR)?\d{1,12})/i) : null;
  if (epmc) {
    const [, src, id] = epmc;
    if (src.toUpperCase() === "MED" && /^\d{1,9}$/.test(id)) return { ok: true, ref: { kind: "pmid", value: id } };
    if (src.toUpperCase() === "PMC") return { ok: true, ref: { kind: "pmcid", value: (id.toUpperCase().startsWith("PMC") ? id : `PMC${id}`).toUpperCase() } };
    if (src.toUpperCase() === "PPR" && /^PPR\d{3,12}$/i.test(id)) return { ok: true, ref: { kind: "ppr", value: id.toUpperCase() } };
  }
  const ppr = full.match(/\b(PPR\d{3,12})\b/i);
  if (ppr) return { ok: true, ref: { kind: "ppr", value: ppr[1].toUpperCase() } };

  // PubMed: pubmed.ncbi.nlm.nih.gov/123, ncbi.nlm.nih.gov/pubmed/123
  const pm = /(^|\.)ncbi\.nlm\.nih\.gov$/.test(host) ? path.match(/^\/(?:pubmed\/)?(\d{1,9})\/?$/) : null;
  if (pm && (host.startsWith("pubmed.") || path.startsWith("/pubmed/"))) return { ok: true, ref: { kind: "pmid", value: pm[1] } };

  // PMC article: pmc.ncbi.nlm.nih.gov/articles/PMC123, ncbi.nlm.nih.gov/pmc/articles/PMC123
  const pmc = /(^|\.)(ncbi\.nlm\.nih\.gov|europepmc\.org)$/.test(host) ? path.match(/\b(PMC\d{1,9})\b/i) : null;
  if (pmc) return { ok: true, ref: { kind: "pmcid", value: pmc[1].toUpperCase() } };

  // A DOI anywhere in the link (doi.org, bioRxiv, medRxiv, publisher pages, ?id=10.x/...)
  const preprintSite = /(^|\.)(bio|med)rxiv\.org$/.test(host);
  const m = full.match(DOI_IN_URL);
  if (m) {
    const doi = cleanDoi(m[1], preprintSite, true);
    return doi ? { ok: true, ref: { kind: "doi", value: doi } } : { ok: false, message: "This DOI is not valid." };
  }
  // nature.com/articles/<id>: Nature's article id is the DOI suffix (10.1038/<id>)
  const nat = host === "nature.com" ? path.match(/^\/articles\/([a-z0-9.\-]{4,80})\/?$/i) : null;
  if (nat) return { ok: true, ref: { kind: "doi", value: `10.1038/${nat[1].toLowerCase()}` } };

  if (preprintSite) {
    return { ok: false, message: "This bioRxiv / medRxiv link does not show the DOI. Open the preprint and paste the link of its page (it contains 10.1101/... or 10.64898/...)." };
  }
  return { ok: false, message: NO_DOI_IN_LINK };
}

export function parsePaperInput(input: string): ParseResult {
  const s = input.trim();
  if (!s) return { ok: false, message: "Paste a link, a DOI or a PubMed ID." };
  if (s.length > MAX_INPUT_LENGTH) return { ok: false, message: "This text is too long to be a link or an identifier." };
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(s)) return { ok: false, message: "This text contains characters that are not allowed." };
  if (/["'<>\\`]/.test(s)) return { ok: false, message: "This text contains characters that are not allowed." };

  // Prefixed identifiers: doi:10.x/y, pmid: 123, pmcid: PMC123
  const prefixed = s.match(/^(doi|pmid|pmcid|pmc)\s*:\s*(.+)$/i);
  const body = prefixed ? prefixed[2].trim() : s;
  const prefix = prefixed?.[1].toLowerCase();

  // A link: with a scheme, or "site.org/..." pasted without it.
  const hasScheme = !prefix && /^[a-z][a-z0-9+.-]*:/i.test(body);
  const bareHost = !prefix && !hasScheme && /^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+\//i.test(body) && !/^10\./.test(body);
  if (hasScheme || bareHost) {
    let url: URL;
    try {
      url = new URL(hasScheme ? body : `https://${body}`);
    } catch {
      return { ok: false, message: "This link is not valid." };
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") return { ok: false, message: BAD_LINK };
    if (url.username || url.password) return { ok: false, message: BAD_LINK };
    const host = url.hostname.toLowerCase();
    if (host === "localhost" || /^[\d.]+$/.test(host) || host.includes(":")) return { ok: false, message: BAD_LINK };
    return fromUrl(url);
  }

  // Europe PMC preprint id: PPR981685
  const ppr = body.match(/^(PPR\d{3,12})$/i);
  if (ppr) return { ok: true, ref: { kind: "ppr", value: ppr[1].toUpperCase() } };

  // PMC id: PMC1234567 (or "pmcid: 1234567")
  const pmc = body.match(/^(?:PMC)?(\d{1,9})$/i);
  if ((/^PMC\d/i.test(body) || prefix === "pmcid" || prefix === "pmc") && pmc) return { ok: true, ref: { kind: "pmcid", value: `PMC${pmc[1]}` } };

  // PubMed id: digits (5+ when bare, to avoid reading a stray number as a paper), or "PMID 123"
  const pm = body.match(/^(?:pmid\s*)?(\d{1,9})$/i);
  if (pm && (prefix === "pmid" || /^pmid/i.test(body) || pm[1].length >= 5)) return { ok: true, ref: { kind: "pmid", value: pm[1] } };

  // DOI, bare (10.x/y) or written in a sentence
  const m = decodeSafe(body).match(DOI_IN_TEXT);
  if (m) {
    const doi = cleanDoi(m[1], false, false);
    return doi ? { ok: true, ref: { kind: "doi", value: doi } } : { ok: false, message: "This DOI is not valid." };
  }

  return { ok: false, message: "This does not look like a DOI, a PubMed ID or a link to a paper." };
}
