// Reads data/cell_lines_db.json (built by scripts/build_cell_lines_db.py) and builds the slim index
// served at /data/cell-lines.json for the cell line check. Server side only, at build time.
// The studies come from public/reports.json; the exposure counts from data/literature_counts.json.
import "server-only";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { docTypeLabel } from "./copy";
import { cleanCellosaurusText, cleanTitle } from "./format";
import { CELL_INDEX_VERSION, normKey, type CellIndex, type CellLine, type Exposure, type Study } from "./cell-search";
import { loadReports } from "./reports";
import { tier } from "./schemas";

export const DB_SCHEMA_VERSION = 2;

const bankRef = z.object({ bank: z.string(), id: z.string() });
const line = z
  .object({
    ac: z.string(),
    name: z.string(),
    aliases: z.array(z.string()),
    misspellings: z.array(z.string()).default([]),
    shared_aliases: z.record(z.string(), z.array(z.string())),
    disambiguation: z.string().nullable(),
    match_aliases: z.array(z.object({ shared_outside_db: z.array(z.string()), shared_inside_db: z.array(z.string()) }).loose()),
    tier,
    cellosaurus_status: z.string().nullable(),
    cellosaurus_evidence: z.string().nullable().transform(cleanCellosaurusText), // display fix, see lib/format.ts
    evidence_pubmed: z.array(z.string()),
    via_parent_line: z.boolean(),
    iclac_id: z.string().nullable(),
    iclac_table: z.union([z.literal(1), z.literal(2), z.null()]),
    authentic_stock: z.array(bankRef),
    catalogue: z.array(bankRef.extend({ discontinued: z.boolean() })),
    species: z.array(z.object({ label: z.string() }).loose()),
    sex: z.string().nullable(),
    disease: z.array(z.object({ label: z.string() }).loose()),
    iclac_facts: z
      .object({
        claimed_species: z.string().nullable(),
        claimed_cell_type: z.string().nullable(),
        contaminating_line: z.string().nullable(),
        contaminating_ac: z.array(z.string()),
        actual_species: z.string().nullable(),
        actual_cell_type: z.string().nullable(),
        reported_by: z.string().nullable(),
        reference_pubmed: z.array(z.string()),
        reference_doi: z.array(z.string()),
      })
      .nullable(),
  })
  .loose();

const dbFile = z.object({
  meta: z
    .object({
      schema_version: z.literal(DB_SCHEMA_VERSION),
      generated_at: z.string(),
      sources: z.array(z.object({ name: z.string(), version: z.string().nullish() }).loose()),
    })
    .loose(),
  cell_lines: z.array(line),
});

const litFile = z.object({
  measured_on: z.string(),
  source: z.string(),
  meaning: z.string(),
  counts: z.record(z.string(), z.number()),
  queries: z.record(z.string(), z.string()),
});

export type CellIndexState = { state: "ok"; data: CellIndex } | { state: "invalid"; reason: string };

const root = () => process.cwd();

function readJson(rel: string): unknown {
  const p = path.join(/*turbopackIgnore: true*/ root(), rel);
  if (!existsSync(/*turbopackIgnore: true*/ p)) return undefined;
  return JSON.parse(readFileSync(/*turbopackIgnore: true*/ p, "utf-8"));
}

/** journals|NAME and preprints|NAME counts, keyed by the normalised name. */
function literature() {
  const raw = readJson("data/literature_counts.json");
  const parsed = litFile.safeParse(raw);
  if (!parsed.success) return null;
  const by = new Map<string, Exposure>();
  for (const [k, n] of Object.entries(parsed.data.counts)) {
    const [kind, name] = k.split("|");
    if (!name || name.startsWith("_")) continue;
    const e = by.get(normKey(name)) ?? { term: name, journals: null, preprints: null };
    if (kind === "journals") e.journals = n;
    if (kind === "preprints") e.preprints = n;
    by.set(normKey(name), e);
  }
  // The window is written in every query: "FIRST_PDATE:[2025-01-01 TO 2026-12-12]".
  const w = Object.values(parsed.data.queries)[0]?.match(/FIRST_PDATE:\[(\S+) TO (\S+)\]/);
  return {
    by,
    meta: {
      measured_on: parsed.data.measured_on,
      source: parsed.data.source,
      meaning: parsed.data.meaning,
      window: w ? `${w[1]} to ${w[2]}` : "",
    },
  };
}

function studiesByLine(): { studies: Record<string, Study[]>; scan: CellIndex["scan"] } {
  const r = loadReports();
  if (r.state !== "ok") return { studies: {}, scan: null };
  const out: Record<string, Study[]> = {};
  for (const rep of r.data.reports) {
    for (const f of rep.findings) {
      (out[f.ac] ??= []).push({
        id: rep.id,
        title: cleanTitle(rep.title),
        date: rep.date ?? null,
        doc: docTypeLabel(rep),
        severity: f.severity,
        counted: f.severity !== "info",
      });
    }
  }
  for (const list of Object.values(out)) {
    list.sort((a, b) => Number(b.counted) - Number(a.counted) || (b.date ?? "").localeCompare(a.date ?? ""));
  }
  return { studies: out, scan: { generated_at: r.data.meta.generated_at } };
}

export function loadCellIndex(): CellIndexState {
  let raw: unknown;
  try {
    raw = readJson("data/cell_lines_db.json");
  } catch {
    return { state: "invalid", reason: "cell_lines_db.json is not valid JSON." };
  }
  if (raw === undefined) return { state: "invalid", reason: "data/cell_lines_db.json is missing." };
  const version = (raw as { meta?: { schema_version?: unknown } })?.meta?.schema_version;
  if (version !== DB_SCHEMA_VERSION) {
    return { state: "invalid", reason: `Database schema ${String(version)} found, ${DB_SCHEMA_VERSION} expected.` };
  }
  const parsed = dbFile.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return { state: "invalid", reason: `cell_lines_db.json ${first.path.join(".")}: ${first.message}` };
  }
  const db = parsed.data;
  const inDb = new Set(db.cell_lines.map((l) => l.ac));
  const lit = literature();
  const { studies, scan } = studiesByLine();
  const version_of = (name: string) => db.meta.sources.find((s) => s.name.startsWith(name))?.version ?? "?";

  const lines: CellLine[] = db.cell_lines.map((l) => {
    const shared = new Set<string>([
      ...Object.values(l.shared_aliases).flat(),
      ...l.match_aliases.flatMap((m) => [...m.shared_outside_db, ...m.shared_inside_db]),
    ]);
    shared.delete(l.ac);
    const exposure = lit ? [l.name, ...l.aliases].map((n) => lit.by.get(normKey(n))).find(Boolean) ?? null : null;
    return {
      ac: l.ac,
      name: l.name,
      aliases: l.aliases,
      misspellings: l.misspellings,
      tier: l.tier,
      iclac_id: l.iclac_id,
      iclac_table: l.iclac_table,
      cellosaurus_status: l.cellosaurus_status,
      cellosaurus_evidence: l.cellosaurus_evidence,
      evidence_pubmed: l.evidence_pubmed,
      via_parent_line: l.via_parent_line,
      authentic_stock: l.authentic_stock,
      catalogue: l.catalogue,
      species: l.species.map((s) => s.label),
      sex: l.sex,
      disease: l.disease.map((d) => d.label),
      iclac: l.iclac_facts,
      homonyms_outside: [...shared].filter((ac) => !inDb.has(ac)).slice(0, 6),
      homonyms_inside: [...shared].filter((ac) => inDb.has(ac)).slice(0, 6),
      disambiguation: l.disambiguation,
      exposure,
    };
  });

  return {
    state: "ok",
    data: {
      index_version: CELL_INDEX_VERSION,
      db_generated_at: db.meta.generated_at,
      cellosaurus_version: version_of("Cellosaurus"),
      iclac_version: version_of("ICLAC"),
      literature: lit?.meta ?? null,
      scan,
      lines,
      studies,
    },
  };
}
