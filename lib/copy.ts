// All user-facing wording that carries an honesty rule lives here (CLAUDE.md 11.2).
// Change a label here, not in a component.
import type { Severity, Tier } from "./schemas";

export const APP_NAME = "CellLedger"; // provisional (CLAUDE.md section 12)

export const KEY_PHRASE = "After the headlines";
export const KEY_SENTENCE = "Build for a problem that left the news but never really got solved.";

export const OPENALEX_LABEL = "bibliographic attention, not confirmed reuse";

// Citation exposure line at the top of a report (OpenAlex cited_by_count of the paper itself).
export const CITATION_EXPOSURE = {
  title: "Citation exposure (OpenAlex)",
  // No count is ever shown as 0 when OpenAlex could not be read.
  status: {
    not_indexed: "not found in OpenAlex",
    no_identifier: "no DOI, PMID or PMCID to look up",
    unavailable: "OpenAlex unavailable at scan time",
    missing: "not looked up yet",
  } as Record<string, string>,
};

export const TIER: Record<Tier, { short: string; long: string; advice: string }> = {
  CRITICAL_NO_STOCK: {
    short: "Critical",
    long: "ICLAC v14 Table 1: no authentic stock is known",
    advice: "No authentic stock of this line is known to exist. Results cannot be attributed to the claimed cell type.",
  },
  ACTIONABLE_REPLACEMENT: {
    short: "Repairable",
    long: "ICLAC v14 Table 2: an authentic stock exists",
    advice: "Some stocks are misidentified, but an authenticated stock exists. Check the source of the cells used.",
  },
  // PENDING: label not yet confirmed by the user (CLAUDE.md section 12, open points).
  CELLOSAURUS_CONTAMINATED: {
    short: "Listed by Cellosaurus",
    long: "Listed by Cellosaurus, absent from ICLAC v14",
    advice: "Cellosaurus flags this line as contaminated or misidentified. It is not in the ICLAC v14 register.",
  },
};

export const FLAG: Record<string, string> = {
  IMPOSSIBLE_STR_CLAIM: "Contradiction to verify: Table 1 line and an STR authentication claim",
  HOMONYM_VERIFY_ID: "Name shared with another cell line: verify the Cellosaurus accession",
  FALSE_POSITIVE_AVOIDED: "Named in a critical context (e.g. excluded or known to be misidentified): not counted",
};

export const STR_SCOPE = {
  local: "The claim is within two sentences of the cell line name.",
  paper_wide: "The claim is elsewhere in Methods, not next to the cell line name.",
};

// Europe PMC gives no server for journal articles (SRC:MED); preprints carry bioRxiv / medRxiv.
export const sourceLabel = (server: string | null | undefined) => server || "Journal article";

// How a study entered the scan (reports.json `selection`). Targeted ones were searched by line name,
// so they are not a random sample: keep the distinction visible.
export const SELECTION = {
  general: "General scan",
  targeted: "Targeted search by line name",
};

export const SEVERITY: Record<Severity, string> = {
  critical: "Critical",
  high: "High",
  medium: "Medium",
  low: "Low",
  info: "Not counted",
  none: "Nothing flagged",
};

export const STATUS = {
  detected: "Detected",
  // Only shown when an e-mail was actually sent after human review (CLAUDE.md section 12).
  contacted: "Contacted",
};

export const METHODS_STATUS: Record<string, string> = {
  ok: "Methods section read",
  no_methods_section: "No Methods section found: not scanned",
};

export const SOURCES = {
  europepmc: { name: "Europe PMC", url: "https://europepmc.org/" },
  cellosaurus: { name: "Cellosaurus", url: "https://www.cellosaurus.org/" },
  iclac: { name: "ICLAC Register v14", url: "https://iclac.org/databases/cross-contaminations/" },
  openalex: { name: "OpenAlex", url: "https://openalex.org/" },
};

export const REPO_URL = "https://github.com/Quantix-eng/cellledger";

export const cellosaurusUrl = (ac: string) => `https://www.cellosaurus.org/${encodeURIComponent(ac)}`;
export const pubmedUrl = (pmid: string) => `https://pubmed.ncbi.nlm.nih.gov/${encodeURIComponent(pmid)}/`;
export const europepmcUrl = (id: string) => `https://europepmc.org/article/PPR/${encodeURIComponent(id)}`;
