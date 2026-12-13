// Contract with the Python output (scripts/audit_preprints.py, SCHEMA_VERSION = 1).
// If the Python side changes the shape, bump schema_version there and here together.
import { z } from "zod";
import { cleanCellosaurusText } from "./format.ts";

export const SCHEMA_VERSION = 1;

export const SEVERITIES = ["none", "info", "low", "medium", "high", "critical"] as const;
export const severity = z.enum(SEVERITIES);
export type Severity = z.infer<typeof severity>;

// Display cap (user decision 2026-12-13, after the audit of the frozen engine). The engine writes "critical"
// only for IMPOSSIBLE_STR_CLAIM (scripts/detector.py). That flag is a contradiction to verify, not a proof: a
// Table 1 line can be studied under its real identity (e.g. SK-N-MC as Ewing sarcoma). So every severity read
// from the engine output is shown at most "high". reports.json is not edited and the engine is not changed.
// "critical" stays in the type: the tier mark of CRITICAL_NO_STOCK uses it (components/ledger/SeverityMark).
export const displaySeverity = (s: Severity): Severity => (s === "critical" ? "high" : s);

export const TIERS = ["CRITICAL_NO_STOCK", "ACTIONABLE_REPLACEMENT", "CELLOSAURUS_CONTAMINATED", "NON_VERIFIABLE"] as const;
export const tier = z.enum(TIERS);
export type Tier = z.infer<typeof tier>;

const evidence = z.object({
  sentence: z.string(),
  match: z.tuple([z.number(), z.number()]),
  matched_text: z.string(),
  alias: z.string(),
  section: z.string(),
  criticism_context: z.boolean(),
  evidence_type: z.string().nullish(), // why the name was read as a cell line (rrid, source, cell_noun...)
});
export type Evidence = z.infer<typeof evidence>;

const bankRef = z.object({ bank: z.string(), id: z.string() });

const findingShape = z.object({
  cell_line: z.string(),
  ac: z.string(),
  tier,
  iclac_id: z.string().nullish(),
  severity,
  flags: z.array(z.string()),
  needs_verification: z.boolean(),
  mentions: z.number(),
  evidence: z.array(evidence),
  str_claim: z.object({ sentence: z.string(), scope: z.enum(["local", "paper_wide"]) }).nullish(),
  cellosaurus_status: z.string().nullish(),
  via_parent_line: z.boolean(),
  cellosaurus_evidence: z.string().nullish().transform(cleanCellosaurusText), // display fix, see lib/format.ts
  evidence_pubmed: z.array(z.string()),
  authentic_stock: z.array(bankRef).nullish(),
  catalogue: z.array(bankRef.extend({ discontinued: z.boolean() })),
  shared_with: z.array(z.string()).default([]), // not written by every scan version
  // Engine v2 names: lines outside the database that share the alias, and the database lines
  // the alias could mean (MULTIPLE_DB_CANDIDATES). Empty when the match is unambiguous.
  shared_with_other_lines: z.array(z.string()).default([]),
  candidates: z.array(z.object({ ac: z.string(), name: z.string(), tier })).default([]),
  confidence: z.string().nullish(),
});
const finding = findingShape.transform((f) => ({ ...f, severity: displaySeverity(f.severity) }));
export type Finding = z.infer<typeof finding>;

const openalex = z.object({
  cited_by_count: z.number().nullish(),
  label: z.string(),
  status: z.string(),
  openalex_id: z.string().nullish(),
  matched_by: z.enum(["doi", "pmid", "pmcid"]).nullish(),
  retrieved_at: z.string().nullish(),
});

const reportShape = z.object({
  id: z.string(),
  europepmc_id: z.string().nullish(),
  doi: z.string().nullish(),
  pmid: z.string().nullish(),
  pmcid: z.string().nullish(),
  title: z.string().nullish(),
  server: z.string().nullish(),
  date: z.string().nullish(),
  url: z.string().nullish(),
  selection: z.string().nullish(),
  methods_status: z.string(),
  severity,
  findings: z.array(finding),
  doc_type: z.string().nullish(), // "journal_article" | "preprint" | "uploaded_pdf"
  // Where the report comes from. Absent = the offline scan (human review applies). The two others are
  // checks run by a visitor on the site: "on_demand" (DOI / PMID / link, text fetched by the server) and
  // "on_demand_pdf" (Methods text read in the visitor's browser: not verifiable, kept private).
  origin: z.enum(["scan", "on_demand", "on_demand_pdf"]).nullish(),
  fulltext_source: z.string().nullish(), // on-demand text source: "NCBI PMC" | "Europe PMC" | "bioRxiv PDF" | "medRxiv PDF"
  // "published": the visitor submitted a preprint (preprint_doi) and its published version in PMC was analysed.
  analysed_version: z.enum(["preprint", "published"]).nullish(),
  preprint_doi: z.string().nullish(),
  published_doi: z.string().nullish(), // a preprint analysed as such whose published version exists (not in PMC)
  added_at: z.string().nullish(), // ISO time the on-demand report was added to the database
  stats: z.object({ sentences: z.number(), str_claims: z.number(), engine: z.string() }).partial(),
  openalex: openalex.nullish(),
});
export const report = reportShape.transform((r) => ({ ...r, severity: displaySeverity(r.severity) }));
export type Report = z.infer<typeof report>;

const source = z.object({
  name: z.string(),
  version: z.string().nullish(),
  url: z.string().nullish(),
  license: z.string().nullish(),
  citation: z.string().nullish(),
  note: z.string().nullish(),
});

// Measured on held-out papers by a person (scripts/evaluate_validation.py -> data/validation_metrics.json).
// Rates are fractions (0-1); wilson95 is [low, high] on the same scale, null when n is 0.
const measure = z.object({
  k: z.number(),
  n: z.number(),
  rate: z.number().nullable(),
  wilson95: z.tuple([z.number(), z.number()]).nullable(),
}).loose();
const precision = measure.extend({
  false_positives: z.number().nullish(),
  false_positives_per_100: z.number().nullish(),
});
const confirmed = measure.extend({ papers_per_confirmed_case: z.number().nullish() });
export const validationMetrics = z.object({
  computed_at: z.string(),
  labelling: z.object({
    labellers: z.array(z.string()),
    rows: z.number(),
    caveats: z.array(z.string()),
  }).loose(),
  detection_precision: z.object({
    all_detections_A1_A2: precision,
    general_sample_A1: precision,
    targeted_search_A2: precision,
    unsure_excluded: z.number(),
  }).loose(),
  str_contradiction_precision: measure,
  misses: z.object({
    B_name_outside_methods_not_flagged: measure,
    C_no_hit_control: measure,
    recall_note: z.string(),
  }).loose(),
  general_sample_confirmed: z.object({
    denominator: z.number(),
    denominator_note: z.string(),
    any_problematic_line_used: confirmed,
    table1_line_used: confirmed,
  }).loose(),
}).loose();
export type ValidationMetrics = z.infer<typeof validationMetrics>;

export const reportsFile = z.object({
  meta: z.object({
    schema_version: z.literal(SCHEMA_VERSION),
    generated_at: z.string(),
    key_phrase: z.string().nullish(),
    database: z.object({
      sources: z.array(source),
      counts: z.object({
        entries: z.number(),
        by_tier: z.record(z.string(), z.number()),
      }).loose(),
      attribution: z.string().nullish(),
    }),
    scan: z.object({
      source: z.string(),
      // Older scans wrote papers_cached / methods_status / severity; since the held-out split the
      // scan writes papers_by_dataset_type_status ("dataset|doc_type|status" -> count) instead.
      papers_cached: z.number().nullish(),
      papers_general_sample: z.number().nullish(),
      methods_status: z.record(z.string(), z.number()).nullish(),
      severity: z.record(z.string(), z.number()).nullish(),
      papers_by_dataset_type_status: z.record(z.string(), z.number()).nullish(),
    }).loose(),
    // Written by the scan. A string means "not measured yet"; the object is the human-labelled result.
    honesty: z.object({
      precision_recall: z.union([z.string(), validationMetrics]),
    }).loose().nullish(),
    // Publication filter applied after the engine (scripts/audit_preprints.py apply_human_review).
    human_review: z.object({
      source: z.string(),
      excluded_false_positives: z.array(z.object({ id: z.string(), reason: z.string() }).loose()),
      str_flag_removed: z.array(z.object({ id: z.string(), cell_line: z.string(), reason: z.string() }).loose()),
    }).loose().nullish(),
    limitations: z.array(z.string()),
    demo_candidates: z.record(z.string(), z.string().nullable()),
  }).loose(),
  reports: z.array(report),
});
export type ReportsFile = z.infer<typeof reportsFile>;

// ---------------------------------------------------------------------------------------------------------
// public/descendants.json (scripts/citation_descendants.py, SCHEMA_VERSION = 1)
export const DESCENDANTS_SCHEMA_VERSION = 1;
export const CITING_GROUPS = ["same_line", "other_line", "no_listed_line", "not_read"] as const;
export type CitingGroup = (typeof CITING_GROUPS)[number];

const citingLineShape = z.object({
  cell_line: z.string(),
  ac: z.string(),
  tier,
  severity,
  sentence: z.string().nullish(),
  match: z.tuple([z.number(), z.number()]).nullish(),
  section: z.string().nullish(),
  review: z.enum(["pending", "confirmed", "unsure", "rejected"]),
});
const citingLine = citingLineShape.transform((l) => ({ ...l, severity: displaySeverity(l.severity) }));
export type CitingLine = z.infer<typeof citingLine>;

const citingPaper = z.object({
  openalex_id: z.string().nullish(),
  doi: z.string().nullish(),
  pmcid: z.string().nullish(),
  title: z.string().nullish(),
  year: z.number().nullish(),
  type: z.string().nullish(),
  group: z.enum(CITING_GROUPS),
  reason: z.string().nullish(),
  europepmc_url: z.string().nullish(),
  lines: z.array(citingLine),
  other_lines: z.array(z.string()),
});
export type CitingPaper = z.infer<typeof citingPaper>;

export const descendantsEntry = z.object({
  openalex_id: z.string().nullish(),
  published_year: z.string().nullish(),
  status: z.enum(["ok", "unavailable"]),
  note: z.string().nullish(),
  flagged_lines: z.array(z.string()),
  children: z.array(citingPaper),
  // On-request mode only (scripts/citing_api.py, /api/citing/[id]): read from NCBI PMC, with caps.
  mode: z.enum(["offline", "on_request"]).nullish(),
  fulltext_source: z.string().nullish(),
  citing_total: z.number().nullish(),
  listed: z.number().nullish(),
  read_limit: z.number().nullish(),
  read_attempted: z.number().nullish(),
  computed_at: z.string().nullish(),
});
export type DescendantsEntry = z.infer<typeof descendantsEntry>;

export const descendantsFile = z.object({
  schema_version: z.literal(DESCENDANTS_SCHEMA_VERSION),
  generated_at: z.string(),
  engine_version: z.string(),
  sources: z.record(z.string(), z.string()),
  limitations: z.array(z.string()),
  funnel: z.object({
    reports: z.number(),
    reports_cited: z.number(),
    citing_links: z.number(),
    citing_papers: z.number(),
    citing_papers_with_pmcid: z.number(),
    citing_papers_methods_read: z.number(),
    citing_papers_same_line: z.number(),
    citing_papers_other_line: z.number(),
    same_line_review: z.object({ confirmed: z.number(), pending: z.number(), unsure: z.number() }),
    rejected_by_review: z.number(),
  }).loose(),
  by_report: z.record(z.string(), descendantsEntry),
}).loose();
export type DescendantsFile = z.infer<typeof descendantsFile>;

// ---------------------------------------------------------------------------------------------------------
// public/literature_trend.json (scripts/literature_trend.py, SCHEMA_VERSION = 1)
export const TREND_SCHEMA_VERSION = 1;
const trendPoint = z.object({
  year: z.number(),
  mentions: z.number(),
  pool: z.number(),
  per_100k: z.number().nullable(),
  complete: z.boolean(),
});
export type TrendPoint = z.infer<typeof trendPoint>;

export const trendFile = z.object({
  schema_version: z.literal(TREND_SCHEMA_VERSION),
  measured_on: z.string(),
  source: z.string(),
  meaning: z.string(),
  pool: z.string(),
  incomplete_year: z.number(),
  reference: z.object({ year: z.number(), label: z.string(), citation: z.string(), url: z.string() }),
  queries: z.record(z.string(), z.string()),
  series: z.array(z.object({
    name: z.string(),
    label: z.string(),
    cellosaurus_ac: z.string(),
    iclac_id: z.string(),
    claimed_identity: z.string(),
    actual_identity: z.string(),
    query: z.string(),
    points: z.array(trendPoint),
  })).min(1),
}).loose();
export type TrendFile = z.infer<typeof trendFile>;

// public/census.json, written by scripts/census.py (SCHEMA_VERSION = 1). Every database line searched in the
// NCBI PMC open-access subset, 2025-2026, engine v2 unchanged. An absolute count of engine detections; the
// precision comes only from human labels (data/census_sample_30.csv), "pending" until then.
export const CENSUS_SCHEMA_VERSION = 1;
const censusPrecision = z.object({
  k: z.number(),
  n: z.number(),
  rate: z.number(),
  wilson95: z.tuple([z.number(), z.number()]),
  unsure_excluded: z.number(),
  estimated_papers_using_flagged_line: z.tuple([z.number(), z.number(), z.number()]),
});
export const censusFile = z.object({
  schema_version: z.literal(CENSUS_SCHEMA_VERSION),
  engine_version: z.string(),
  generated_at: z.string(),
  window: z.tuple([z.string(), z.string()]),
  method: z.object({
    retrieval: z.string(),
    full_text: z.string(),
    not_covered: z.string(),
    engine: z.string(),
    lines_searched: z.number(),
    cap_per_line: z.number().nullish(),
    capped_searches: z.record(z.string(), z.number().nullable()),
    excluded_tuning_papers: z.number(),
    meaning: z.string(),
  }),
  papers: z.object({ found: z.number(), by_status: z.record(z.string(), z.number()), scanned_ok: z.number() }),
  detections: z.object({
    papers_with_detection: z.number(),
    papers_by_highest_tier: z.record(z.string(), z.number()),
    papers_with_iclac_table1_line: z.number(),
    papers_with_str_contradiction_candidate: z.number(),
    by_doc_type: z.record(z.string(), z.number()),
    by_year: z.record(z.string(), z.number()),
    top_lines: z.record(z.string(), z.number()),
  }),
  precision_census_sample: z.union([z.string(), censusPrecision]),
});
export type CensusFile = z.infer<typeof censusFile>;
