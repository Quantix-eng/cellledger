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
  /** Misspellings Cellosaurus lists for the line (e.g. BGC-803 for MGC-803): searchable, never shown as names. */
  misspellings?: string[];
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
  /** Bank link templates, added in the browser from /cellosaurus/meta.json (not served by the route). */
  banks?: Record<string, BankInfo> | null;
};

// ---------------------------------------------------------------------------------------------
// Search

/** "SMMC-7721", "smmc 7721", "SMMC_7721" -> "smmc7721". NFKC fixes full-width characters. */
export const normKey = (s: string) =>
  s
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s\-_./(),:;'’"]+/g, "");

export type MatchKind = "name" | "ac" | "alias" | "misspelling" | "catalogue";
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
    for (const m of l.misspellings ?? []) out.push({ key: normKey(m), via: { kind: "misspelling", text: m } });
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
  misspelling: [92, 0, 0], // exact only: a typo must not pull a line into prefix or substring results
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

// ---------------------------------------------------------------------------------------------
// Cellosaurus extract: every line NOT in the flagged register, served as static shards from
// public/cellosaurus/ (built by scripts/build_cellosaurus_index.py). Loaded on demand, cached.

export const CLEAN_INDEX_VERSION = 2;

export type BankInfo = { label: string; name: string; url: string | null };
export type CleanMeta = {
  schema_version: number;
  source: { version: string; date: string };
  banks: Record<string, BankInfo>;
  split_prefixes: string[];
  counts: { entries: number; terms_in_obo: number };
  bank_links_source: string;
};

type RawRecord = {
  n: string;
  s?: string[];
  sp?: string[];
  sx?: string;
  c?: string;
  d?: string[];
  site?: string;
  cat?: [string, string, 0 | 1][];
  p?: [string, string];
  warn?: { status: string; evidence: string; pubmed: string[] };
  iw?: string;
};

/** A line Cellosaurus does not flag as contaminated or misidentified (or only with a weaker warning). */
export type CleanLine = {
  ac: string;
  name: string;
  synonyms: string[];
  species: string[];
  sex: string | null;
  category: string | null;
  disease: string[];
  site: string | null;
  catalogue: { bank: string; id: string; discontinued: boolean }[];
  parent: { ac: string; name: string } | null;
  warn: { status: string; evidence: string; pubmed: string[] } | null;
  iclac_withdrawn: string | null;
};

export type CleanHit = { ac: string; label: string; kind: "n" | "s" | "c"; exact: boolean; warn: boolean };

const BANK_ALIAS: Record<string, string> = { RIKEN: "RCB" };

/** Catalogue page of a bank, from the Cellosaurus link templates. Null when the bank has none. */
export function bankLink(banks: Record<string, BankInfo> | null | undefined, bank: string, id: string) {
  const b = banks?.[bank] ?? banks?.[BANK_ALIAS[bank]];
  return b?.url ? b.url.replace("%s", encodeURIComponent(id)) : null;
}
export const bankLabel = (banks: Record<string, BankInfo> | null | undefined, bank: string) =>
  banks?.[bank]?.label ?? bank;

/** Shard file for a normalised query: 2-character prefix, longer where the build split a shard. */
export function shardFor(q: string, split: Set<string>) {
  if (q.length < 2) return null;
  let p = q.slice(0, 2);
  while (split.has(p) && q.length > p.length) p = q.slice(0, p.length + 1);
  return p.replace(/[^a-z0-9]/g, "_");
}

const AC_RE = /^cvcl[0-9a-z]{4}$/;
const KIND_RANK = { n: 0, s: 1, c: 2 } as const;

export class CleanStore {
  readonly meta: CleanMeta;
  readonly split: Set<string>;
  private bankKeys: [string, string][]; // [normalised bank label, bank key]
  private keyFiles = new Map<string, Promise<[string, string, string, CleanHit["kind"], 0 | 1][]>>();
  private entryFiles = new Map<string, Promise<Record<string, RawRecord>>>();

  private constructor(meta: CleanMeta) {
    this.meta = meta;
    this.split = new Set(meta.split_prefixes);
    this.bankKeys = Object.entries(meta.banks).flatMap(([k, b]) => [
      [normKey(b.label), k] as [string, string],
      [normKey(k), k] as [string, string],
    ]);
  }

  static async load(): Promise<{ ok: true; store: CleanStore } | { ok: false; reason: string }> {
    try {
      const res = await fetch("/cellosaurus/meta.json");
      if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` };
      const meta = (await res.json()) as CleanMeta;
      if (meta?.schema_version !== CLEAN_INDEX_VERSION) return { ok: false, reason: `version ${String(meta?.schema_version)}` };
      return { ok: true, store: new CleanStore(meta) };
    } catch {
      return { ok: false, reason: "network error" };
    }
  }

  private file<T>(cache: Map<string, Promise<T>>, url: string, empty: T): Promise<T> {
    let p = cache.get(url);
    if (!p) {
      p = fetch(url)
        .then((r) => (r.ok ? (r.json() as Promise<T>) : empty))
        .catch(() => {
          cache.delete(url); // retry on the next keystroke
          return empty;
        });
      cache.set(url, p);
    }
    return p;
  }

  /** Prefix search over names, synonyms and catalogue numbers ("ATCC CCL-185" works too). */
  async search(query: string, limit = 8): Promise<CleanHit[]> {
    const q = normKey(query);
    if (q.length < 2) return [];
    const byAc = new Map<string, CleanHit & { len: number }>();
    const add = (h: CleanHit, len: number) => {
      const cur = byAc.get(h.ac);
      if (!cur || Number(h.exact) > Number(cur.exact) || (h.exact === cur.exact && KIND_RANK[h.kind] < KIND_RANK[cur.kind]))
        byAc.set(h.ac, { ...h, len });
    };

    if (AC_RE.test(q)) {
      const l = await this.line(q.toUpperCase().replace(/^CVCL/, "CVCL_"));
      if (l) add({ ac: l.ac, label: l.name, kind: "n", exact: true, warn: !!l.warn }, 0);
    }
    // Catalogue number typed with its bank: "atccccl185" -> look up "ccl185" among that bank's numbers.
    const variants: { q: string; bank: string | null }[] = [{ q, bank: null }];
    for (const [label, bank] of this.bankKeys) {
      if (q.startsWith(label) && q.length - label.length >= 2) variants.push({ q: q.slice(label.length), bank });
    }
    await Promise.all(
      variants.map(async (v) => {
        const f = shardFor(v.q, this.split);
        if (!f) return;
        const rows = await this.file(this.keyFiles, `/cellosaurus/k/${f}.json`, []);
        const bankLbl = v.bank ? this.meta.banks[v.bank]?.label : null;
        for (const [key, ac, label, kind, w] of rows) {
          if (!key.startsWith(v.q)) continue;
          if (bankLbl && !(kind === "c" && label.startsWith(bankLbl + " "))) continue;
          add({ ac, label, kind, exact: key === v.q, warn: w === 1 }, key.length);
        }
      }),
    );
    return [...byAc.values()]
      .sort((a, b) => Number(b.exact) - Number(a.exact) || KIND_RANK[a.kind] - KIND_RANK[b.kind] || a.len - b.len || a.label.localeCompare(b.label))
      .slice(0, limit)
      .map(({ len: _len, ...h }) => h);
  }

  async line(ac: string): Promise<CleanLine | null> {
    const AC = ac.trim().toUpperCase();
    const recs = await this.file(this.entryFiles, `/cellosaurus/e/${AC.slice(-2).toLowerCase().replace(/[^a-z0-9]/g, "_")}.json`, {});
    const r = recs[AC];
    if (!r) return null;
    return {
      ac: AC,
      name: r.n,
      synonyms: r.s ?? [],
      species: r.sp ?? [],
      sex: r.sx ?? null,
      category: r.c ?? null,
      disease: r.d ?? [],
      site: r.site ?? null,
      catalogue: (r.cat ?? []).map(([bank, id, d]) => ({ bank, id, discontinued: d === 1 })),
      parent: r.p ? { ac: r.p[0], name: r.p[1] } : null,
      warn: r.warn ?? null,
      iclac_withdrawn: r.iw ?? null,
    };
  }
}
