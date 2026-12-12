// All user-facing wording that carries an honesty rule lives here (CLAUDE.md 11.2).
// Change a label here, not in a component.
import { plural } from "./format";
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
// Europe PMC ids: PPR... for preprints, a bare PMID for journal articles (SRC:MED), PMC... otherwise.
export const europepmcUrl = (id: string) => {
  const src = /^PPR/i.test(id) ? "PPR" : /^PMC/i.test(id) ? "PMC" : "MED";
  return `https://europepmc.org/article/${src}/${encodeURIComponent(id)}`;
};

// ---------------------------------------------------------------------------------------------
// Report page (/report/[id]). Read top to bottom: verdict, what to do, evidence, sources.

export const docTypeLabel = (r: { server?: string | null; doc_type?: string | null }) =>
  r.server ? `${r.server} preprint` : r.doc_type === "preprint" ? "Preprint" : "Journal article";

export const REPORT = {
  eyebrow: "Cell-line integrity report",
  intro:
    "CellLedger read the Methods section of this paper and compared every cell line it names with the ICLAC v14 register and Cellosaurus.",
  back: "All detected papers",
  caveat:
    "A name in Methods is not proof that the misidentified stock was used. It is a lead for a human to check.",
  nextTitle: "What you can do",
  findingsTitle: "Flagged cell lines",
  notCountedTitle: "Named but not counted",
  notCountedIntro: "These lines are named only to exclude or criticise them. They do not count against the paper.",
  howFound: "How it entered the scan",
  targetedNote: (line: string) => `Searched for ${line} by name: not part of the random sample.`,
  generalNote: "Random sample of recent open-access papers.",
  glance: { lines: "Flagged lines", verify: "Points to verify", sentences: "Methods sentences read" },
  howToRead: [
    "Only the Methods section is read: not the abstract, results or discussion.",
    "A line is counted only with cell-line evidence next to its name (supplier, RRID, the word “cells”, a list of cell lines).",
    "Each finding quotes the exact sentence, so you can check it in the paper.",
  ],
};

/** One-sentence verdict, built from the most severe finding (findings are sorted by severity). */
export function verdictHeadline(
  r: { severity: Severity; methods_status: string },
  counted: { cell_line: string; tier: Tier }[],
) {
  if (r.methods_status !== "ok") return "Not scanned: no Methods section was found in the full text.";
  if (r.severity === "none") return "No misidentified or contaminated cell line found in the Methods.";
  if (!counted.length) return "A misidentified cell line is named, but only to exclude or criticise it.";
  const [top, ...rest] = counted;
  const what: Record<Tier, string> = {
    CRITICAL_NO_STOCK: "a misidentified cell line with no authentic stock",
    ACTIONABLE_REPLACEMENT: "a cell line with misidentified stocks in circulation",
    CELLOSAURUS_CONTAMINATED: "a line flagged as contaminated by Cellosaurus",
  };
  // "named", not "used": a name in Methods is a lead, not proof of the stock used.
  const more = rest.length ? ` ${rest.length === 1 ? "One other flagged line is" : `${rest.length} other flagged lines are`} named too.` : "";
  return `${top.cell_line} is named in the Methods: ${what[top.tier]}.${more}`;
}

export function verdictDetail(r: { severity: Severity; methods_status: string }, sentences?: number) {
  if (r.methods_status !== "ok") return "Without a Methods section there is nothing to check. This is not a clean result.";
  if (r.severity === "none")
    return `Checked ${sentences ? plural(sentences, "Methods sentence") + " " : ""}against ICLAC v14 (Tables 1 and 2) and Cellosaurus. A clean result covers only the text we could read.`;
  if (r.severity === "info") return "Nothing is counted against this paper.";
  return null;
}

// Why a name was read as a cell line (detector evidence_type).
export const EVIDENCE_TYPE: Record<string, string> = {
  rrid: "RRID given",
  source: "supplier or cell bank named",
  cell_noun: "followed by “cells”",
  list_intro: "in a list introduced as cell lines",
  list: "in a list of cell lines",
  table: "key resources table",
};

export const IDENTITY = {
  claimed: "Originally thought to be",
  actual: "Shown to be",
  source: "Cellosaurus",
  viaParent: (p: string) => `Through its parent line ${p}.`,
};

// Three readers, three next steps. Shown only when at least one line is counted.
export const NEXT_STEPS = {
  reader: {
    title: "Reading or reviewing this paper",
    body: "Open the Methods and check the quoted sentences. Ask the authors which stock was used and whether it was authenticated.",
  },
  author: {
    title: "Author of this paper",
    body: "Compare your STR profile with the Cellosaurus reference. The draft below lists the evidence; nothing is sent.",
  },
  lab: {
    title: "Working with this cell line",
    stock: "An authentic stock exists. Order from the bank and authenticate on arrival.",
    noStock: "No authentic stock is known. Results describe the contaminating line, not the claimed tissue.",
    other: "Check the Cellosaurus entry and authenticate your vials by STR before use.",
  },
};

export const VERIFY = {
  title: "To verify",
  strShort: "Contradiction to verify:",
  strShortBody: "the Methods also claim STR authentication for this line.",
  str: "The Methods claim STR authentication, but no authentic stock of this line is known.",
  strCaveat: "Authors may also use STR to reveal a contamination: read the context before concluding.",
  candidates: (alias: string) => `“${alias}” can mean more than one line in the register. Check the supplier and catalogue number in the paper:`,
  homonym: "This name is also used by a line outside the register. Check the Cellosaurus accession:",
};

/** Plain-text e-mail draft for the authors. Copied to the clipboard only; never sent by the app. */
export function selfAuditDraft(
  r: { title?: string | null; doi?: string | null },
  lines: {
    cell_line: string;
    ac: string;
    tier: Tier;
    cellosaurus_evidence?: string | null;
    str_claim?: { sentence: string } | null;
  }[],
) {
  const ref = `“${(r.title ?? "your paper").replace(/<[^>]+>/g, "")}”${r.doi ? ` (https://doi.org/${r.doi})` : ""}`;
  const body = lines
    .map((f) => {
      const parts = [
        `- ${f.cell_line} (Cellosaurus ${f.ac}, ${cellosaurusUrl(f.ac)}): ${TIER[f.tier].long}.`,
        f.cellosaurus_evidence ? `  Cellosaurus: ${f.cellosaurus_evidence}` : "",
        f.str_claim ? `  Your Methods state: “${f.str_claim.sentence}” If an STR profile is available, comparing it with the Cellosaurus reference would settle the identity of the cells used.` : "",
      ];
      return parts.filter(Boolean).join("\n");
    })
    .join("\n");
  return [
    "Dear authors,",
    "",
    `While reading the Methods of ${ref}, I noticed that it names the following cell line(s), which public registers list as misidentified or contaminated:`,
    "",
    body,
    "",
    "This comes from an automated text match, not from a test of your cells. The cells you used may have been checked already, or the issue may be addressed elsewhere. If so, a short note in the paper would help readers.",
    "",
    "Sources: ICLAC Register of Misidentified Cell Lines v14 (https://iclac.org/databases/cross-contaminations/), Cellosaurus (https://www.cellosaurus.org/).",
    "",
    "Kind regards,",
    "[Your name]",
  ].join("\n");
}
