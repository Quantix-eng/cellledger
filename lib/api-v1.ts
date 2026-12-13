// Public API v1 (/api/v1/check): the JSON contract. Pure functions, no I/O, unit-tested in api-v1.test.ts.
// The route (app/api/v1/check/route.ts) loads the data and calls these. Every caveat that qualifies a
// result travels with it, so a machine reader gets the same honesty rules as a person on the site.
import { identityOf, type Hit } from "./cell-search.ts";
import {
  cellosaurusUrl,
  DATA_ATTRIBUTION,
  FLAG,
  isCellosaurusAc,
  OPENALEX_LABEL,
  SOURCES,
  TIER,
  verdictHeadline,
} from "./copy.ts";
import type { Report } from "./schemas";

export const API_VERSION = "1";

export type Precision = { k: number; n: number; rate: number | null; wilson95: [number, number] | null } | null;

const sources = {
  iclac: { ...SOURCES.iclac, license: "CC BY-NC-ND 4.0" },
  cellosaurus: { ...SOURCES.cellosaurus, version: "57.0", license: "CC BY 4.0" },
  attribution: DATA_ATTRIBUTION,
};

const PAPER_CAVEATS = [
  "A finding is a name match with cell-line evidence in the Methods section. It is not proof that the stock the lab used was contaminated.",
  "Only the Methods section is read; lines named only in Results, figure legends or supplements are missed. Recall is not measured.",
  "A STR contradiction is a candidate for a human to check: authors may have used STR to reveal the contamination.",
];

function reportOrigin(r: Report): { kind: string; human_reviewed: boolean; note: string } {
  if (r.origin === "on_demand")
    return { kind: "on_request", human_reviewed: false, note: "Checked on request by the engine. Not human-reviewed." };
  if (r.selection?.startsWith("weekly:"))
    return { kind: "weekly_scan", human_reviewed: false, note: "Found by the weekly automatic scan. Not human-reviewed." };
  return {
    kind: "offline_scan",
    human_reviewed: false,
    note: "From the offline scan. Only papers in the human-labelled validation sample were reviewed by a person; detections labelled wrong were removed.",
  };
}

export function paperPayload(r: Report, opts: { siteUrl: string; precision: Precision; existing: boolean }) {
  const counted = r.findings.filter((f) => f.severity !== "info");
  return {
    api_version: API_VERSION,
    kind: "paper" as const,
    paper: {
      title: r.title ?? null,
      doi: r.doi ?? null,
      pmid: r.pmid ?? null,
      pmcid: r.pmcid ?? null,
      date: r.date ?? null,
      doc_type: r.doc_type ?? null,
      full_text_source: r.fulltext_source ?? (r.origin ? null : "Europe PMC"),
      analysed_version: r.analysed_version ?? null,
      preprint_doi: r.preprint_doi ?? null,
    },
    report: {
      id: r.id,
      url: `${opts.siteUrl}/report/${encodeURIComponent(r.id)}`,
      already_known: opts.existing,
      origin: reportOrigin(r),
    },
    verdict: {
      severity: r.severity,
      methods_status: r.methods_status,
      headline: verdictHeadline(r, counted),
      counted_findings: counted.length,
    },
    findings: r.findings.map((f) => ({
      cell_line: f.cell_line,
      accession: f.ac,
      record_url: cellosaurusUrl(f.ac),
      tier: f.tier,
      tier_label: TIER[f.tier].long,
      advice: TIER[f.tier].advice,
      iclac_id: f.iclac_id ?? null,
      authentic_stock: f.authentic_stock ?? [],
      severity: f.severity,
      counted: f.severity !== "info",
      flags: f.flags.map((code) => ({ code, label: FLAG[code] ?? (code in TIER ? TIER[code as keyof typeof TIER].long : code) })),
      needs_verification: f.needs_verification,
      str_claim: f.str_claim ?? null,
      evidence: f.evidence.slice(0, 3).map((e) => ({
        sentence: e.sentence,
        matched_text: e.matched_text,
        evidence_type: e.evidence_type ?? null,
        criticism_context: e.criticism_context,
      })),
    })),
    citation_exposure: r.openalex?.cited_by_count != null
      ? { cited_by_count: r.openalex.cited_by_count, label: OPENALEX_LABEL, retrieved_at: r.openalex.retrieved_at ?? null }
      : null,
    measured_precision: opts.precision
      ? { ...opts.precision, note: "Engine v2 on papers fetched after the rules were frozen, labelled by one person blind to the engine decisions (not to the line name). First sample: 35/38. Recall not fully measured. See /methodology." }
      : null,
    caveats: PAPER_CAVEATS,
    sources,
  };
}

const NOT_LISTED_NOTE =
  "Not in CellLedger's register of flagged lines (ICLAC v14 Tables 1 and 2, Cellosaurus status Contaminated or Misidentified, non-verifiable identifiers). This is not an authentication: check the Cellosaurus entry and STR-profile your stock.";

export function cellPayload(query: string, hits: Hit[], suggestions: Hit[], opts: { siteUrl: string }) {
  const check = `${opts.siteUrl}/cell-line-check?q=${encodeURIComponent(query)}`;
  const matches = hits.map(({ line, via }) => {
    const id = identityOf(line);
    return {
      name: line.name,
      accession: line.ac,
      record_url: cellosaurusUrl(line.ac),
      in_cellosaurus: isCellosaurusAc(line.ac),
      matched_via: { kind: via.kind, text: via.text, bank: via.bank ?? null },
      tier: line.tier,
      tier_label: TIER[line.tier].long,
      advice: TIER[line.tier].advice,
      iclac_id: line.iclac_id,
      iclac_table: line.iclac_table,
      authentic_stock: line.authentic_stock,
      cellosaurus_status: line.cellosaurus_status,
      via_parent_line: line.via_parent_line,
      claimed_identity: id.claimed,
      actual_identity: id.actual,
      contaminating_line: id.contaminant,
      other_lines_sharing_the_name: [...line.homonyms_inside, ...line.homonyms_outside],
    };
  });
  return {
    api_version: API_VERSION,
    kind: "cell_line" as const,
    query,
    status: matches.length === 0 ? ("not_listed" as const) : matches.length === 1 ? ("flagged" as const) : ("ambiguous" as const),
    matches,
    note: matches.length === 0 ? NOT_LISTED_NOTE : matches.length > 1 ? "This name matches several flagged lines: check the accession or catalogue number." : null,
    did_you_mean: matches.length === 0 ? suggestions.slice(0, 5).map((h) => ({ name: h.line.name, accession: h.line.ac })) : [],
    check_url: check,
    sources,
  };
}
