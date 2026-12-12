// Fetches a paper's JATS XML from Europe PMC and extracts contact candidates. Runs on demand in an
// admin route handler. Europe PMC full text took 10 to 40 s per paper when measured on 2026-12-12,
// so the route raises its maxDuration to 60 s (the Hobby maximum without Fluid compute) and the
// result is cached in the contact store. One request, no retry.
// The addresses are returned to the reviewer only; they are never written to public/ or the repo.
import "server-only";
import type { Report } from "@/lib/schemas";
import { extractCandidates, type Candidate } from "./extract";

const EPMC = "https://www.ebi.ac.uk/europepmc/webservices/rest";
const UA = "CellLedger-hackathon/0.1 (open research tool)"; // same generic UA as scripts/audit_preprints.py
export const FETCH_TIMEOUT_MS = 50_000;

export type CandidateLookup =
  | { status: "ok"; candidates: Candidate[]; source_url: string }
  | { status: "none_found"; candidates: []; source_url: string }
  | { status: "no_fulltext_id" | "timeout" | "unavailable"; candidates: []; source_url: string | null; detail?: string };

/** Europe PMC full-text id: the PPR id for a preprint, the PMCID for a journal article. */
export function fullTextId(r: Pick<Report, "doc_type" | "europepmc_id" | "pmcid">) {
  if (r.doc_type === "preprint" || /^PPR/i.test(r.europepmc_id ?? "")) return r.europepmc_id ?? null;
  return r.pmcid ?? null;
}

export async function lookupCandidates(r: Report): Promise<CandidateLookup> {
  const id = fullTextId(r);
  if (!id) return { status: "no_fulltext_id", candidates: [], source_url: null };
  const url = `${EPMC}/${encodeURIComponent(id)}/fullTextXML`;
  let xml: string;
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Accept: "application/xml" },
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      cache: "no-store",
    });
    if (!res.ok) return { status: "unavailable", candidates: [], source_url: url, detail: `Europe PMC answered ${res.status}` };
    xml = await res.text();
  } catch (e) {
    const timeout = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    return { status: timeout ? "timeout" : "unavailable", candidates: [], source_url: url };
  }
  const candidates = extractCandidates(xml);
  return candidates.length
    ? { status: "ok", candidates, source_url: url }
    : { status: "none_found", candidates: [], source_url: url };
}
