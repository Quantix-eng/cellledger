// Cell line check: the index shape served at /data/cell-lines.json and the search over it.
// Pure and client-safe (no fs, no JSX). Built server side by lib/cell-lines.ts.
import { parseIdentity } from "./identity.ts";
import type { Severity, Tier } from "./schemas";

export const CELL_INDEX_VERSION = 1;

export type BankRef = { bank: string; id: string };

/** ICLAC v14 factual columns (Tables 1 and 2 only). The free-text Notes column is not carried. */
export type IclacFacts = {
  claimed_species: string | null;
  claimed_cell_type: string | null;
  contaminating_line: string | null;
  contaminating_ac: string[];
  actual_species: string | null;
  actual_cell_type: string | null;
  reported_by: string | null;
  reference_pubmed: string[];
  reference_doi: string[];
};

export type Study = {
  id: string;
  title: string;
  date: string | null;
  doc: string; // "bioRxiv preprint", "Journal article"...
  severity: Severity; // severity of this line's finding in that paper
  counted: boolean; // false: named only to criticise or exclude it
};

export type Exposure = { term: string; journals: number | null; preprints: number | null };

export type CellLine = {
  ac: string;
  name: string;
  aliases: string[];
  tier: Tier;
  iclac_id: string | null;
  iclac_table: 1 | 2 | null;
  cellosaurus_status: string | null;
  cellosaurus_evidence: string | null;
  evidence_pubmed: string[];
  via_parent_line: boolean;
  authentic_stock: BankRef[];
  catalogue: (BankRef & { discontinued: boolean })[];
  species: string[];
  sex: string | null;
  disease: string[];
  iclac: IclacFacts | null;
  /** Cellosaurus lines outside the register that share one of this line's names. */
  homonyms_outside: string[];
  /** Other register lines that share one of this line's names. */
  homonyms_inside: string[];
  disambiguation: string | null;
  exposure: Exposure | null;
};

export type CellIndex = {
  index_version: number;
  db_generated_at: string;
  cellosaurus_version: string;
  iclac_version: string;
  literature: { measured_on: string; source: string; meaning: string; window: string } | null;
  scan: { generated_at: string } | null;
  lines: CellLine[];
  /** ac -> papers of the last scan that name this line in Methods. */
  studies: Record<string, Study[]>;
};

// ---------------------------------------------------------------------------------------------
// Search

/** "SMMC-7721", "smmc 7721", "SMMC_7721" -> "smmc7721". NFKC fixes full-width characters. */
export const normKey = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s\-_./(),:;'’"]+/g, "");

export type MatchKind = "name" | "ac" | "alias" | "catalogue";
export type Via = { kind: MatchKind; text: string; bank?: string; discontinued?: boolean };
export type Hit = { line: CellLine; via: Via; score: number; exact: boolean };

type Key = { key: string; via: Via };
export type SearchIndex = { lines: CellLine[]; keys: Key[][] };

export function buildSearchIndex(lines: CellLine[]): SearchIndex {
  const keys = lines.map((l) => {
    const out: Key[] = [
      { key: normKey(l.name), via: { kind: "name", text: l.name } },
      { key: normKey(l.ac), via: { kind: "ac", text: l.ac } },
    ];
    for (const a of l.aliases) if (a !== l.name) out.push({ key: normKey(a), via: { kind: "alias", text: a } });
    for (const c of l.catalogue) {
      const via: Via = { kind: "catalogue", text: c.id, bank: c.bank, discontinued: c.discontinued };
      out.push({ key: normKey(c.id), via }, { key: normKey(c.bank + c.id), via });
    }
    return out.filter((k) => k.key);
  });
  return { lines, keys };
}

// Exact beats prefix beats substring; within a level, the line's own name beats an alias.
const SCORE: Record<MatchKind, [exact: number, prefix: number, sub: number]> = {
  name: [100, 70, 40],
  ac: [98, 60, 0],
  alias: [95, 65, 35],
  catalogue: [90, 60, 30],
};
export const EXACT = 90;

export function search(ix: SearchIndex, query: string, limit = 8): Hit[] {
  const q = normKey(query);
  if (!q) return [];
  const hits: Hit[] = [];
  ix.lines.forEach((line, i) => {
    let best: Hit | null = null;
    for (const { key, via } of ix.keys[i]) {
      const [e, p, s] = SCORE[via.kind];
      const score = key === q ? e : key.startsWith(q) ? p : q.length >= 3 && key.includes(q) ? s : 0;
      if (score && (!best || score > best.score)) best = { line, via, score, exact: score >= EXACT };
    }
    if (best) hits.push(best);
  });
  return hits
    .sort((a, b) => b.score - a.score || a.line.name.length - b.line.name.length || a.line.name.localeCompare(b.line.name))
    .slice(0, limit);
}

/** Lines whose name, alias, accession or catalogue number equals the query (after normalisation). */
export function exactHits(ix: SearchIndex, query: string): Hit[] {
  return search(ix, query, 50).filter((h) => h.exact);
}

export const findByAc = (ix: SearchIndex, ac: string) => ix.lines.find((l) => l.ac.toUpperCase() === ac.trim().toUpperCase());

/** The searched catalogue number is one of the ICLAC authentic stock locations. */
export const isAuthenticStock = (line: CellLine, via: Via | null) =>
  via?.kind === "catalogue" && line.authentic_stock.some((s) => s.bank === via.bank && normKey(s.id) === normKey(via.text));

/** "Liver, hepatocellular carcinoma" -> "hepatocellular carcinoma": a usable Cellosaurus search term. */
export function cellTypeTerm(cellType: string | null | undefined) {
  if (!cellType || /^unknown$/i.test(cellType)) return null;
  const last = cellType.split(",").pop()!.trim();
  return last || cellType;
}

/** Client fetch of the static index. Never throws: the page shows an explicit error state. */
export async function fetchCellIndex(): Promise<{ ok: true; data: CellIndex } | { ok: false; reason: string }> {
  try {
    const res = await fetch("/data/cell-lines.json");
    if (!res.ok) return { ok: false, reason: `The register could not be loaded (HTTP ${res.status}).` };
    const data = (await res.json()) as CellIndex & { error?: string };
    if (data?.error) return { ok: false, reason: data.error };
    if (data?.index_version !== CELL_INDEX_VERSION || !Array.isArray(data.lines)) {
      return { ok: false, reason: `Index version ${String(data?.index_version)} found, ${CELL_INDEX_VERSION} expected.` };
    }
    return { ok: true, data };
  } catch {
    return { ok: false, reason: "The register could not be loaded. Check your connection and reload the page." };
  }
}

// ---------------------------------------------------------------------------------------------
// Claimed versus actual identity: ICLAC facts first (structured), else the Cellosaurus comment.

export type LineIdentity = {
  source: "iclac" | "cellosaurus" | "none";
  claimed: string | null; // "Human · Liver, hepatocellular carcinoma"
  actual: string | null; // "Human · Cervical adenocarcinoma"
  contaminant: { name: string; ac: string | null } | null;
  /** Short forms for sentences: "hepatocellular carcinoma", "HeLa, cervical adenocarcinoma". */
  claimedShort: string | null;
  actualShort: string | null;
};

const known = (s: string | null | undefined) => (s && !/^unknown$/i.test(s.trim()) ? s.trim() : null);
/** Lowercase a leading capital only for ordinary words ("Breast" -> "breast", "HeLa" kept). */
const lc = (s: string) => (/^[A-Z][a-z]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);
const animal = (species: string | null) => species?.split(",")[0].trim() ?? null;
const join = (...p: (string | null)[]) => p.filter(Boolean).join(" · ") || null;

export function identityOf(line: CellLine): LineIdentity {
  const f = line.iclac;
  if (f && (f.actual_cell_type || f.contaminating_line || f.actual_species)) {
    const sameSpecies = animal(f.claimed_species) === animal(f.actual_species);
    const type = cellTypeTerm(f.claimed_cell_type);
    const claimedShort = type ? (sameSpecies ? lc(type) : `${animal(f.claimed_species)} ${lc(type)}`) : null;
    const cont = known(f.contaminating_line);
    const actType = known(f.actual_cell_type);
    const actualShort = cont ? (actType ? `${cont}, ${lc(actType)}` : cont) : actType ? (sameSpecies ? lc(actType) : `${animal(f.actual_species)} ${lc(actType)}`) : null;
    return {
      source: "iclac",
      claimed: join(f.claimed_species, f.claimed_cell_type),
      actual: join(f.actual_species, f.actual_cell_type),
      contaminant: f.contaminating_line ? { name: f.contaminating_line, ac: f.contaminating_ac[0] ?? null } : null,
      claimedShort,
      actualShort,
    };
  }
  const id = parseIdentity(line.cellosaurus_evidence);
  if (id.actual || id.claimed) {
    return {
      source: "cellosaurus",
      claimed: id.claimed,
      actual: id.actual,
      contaminant: null,
      claimedShort: id.claimed ? lc(id.claimed) : null,
      actualShort: id.actual,
    };
  }
  return { source: "none", claimed: null, actual: null, contaminant: null, claimedShort: null, actualShort: null };
}
