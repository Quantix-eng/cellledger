"use client";

import { ArrowDown, ArrowUp, ExternalLink, RotateCcw } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { FLAG, ON_DEMAND, OPENALEX_LABEL, SELECTION, SEVERITY, SOURCES, TIER } from "@/lib/copy";
import { formatDate } from "@/lib/format";
import { SEVERITIES, TIERS, type Severity, type Tier } from "@/lib/schemas";
import { SeverityMark } from "./SeverityMark";

export type TableRow = {
  id: string;
  title: string;
  source: string;
  date: string | null;
  doi: string | null;
  url: string | null;
  severity: Severity;
  lines: string[];
  tiers: Tier[];
  strClaim: boolean;
  idCheck: boolean;
  citedBy: number | null;
  openalexUrl: string | null;
  citedAt: string | null;
  targeted: boolean;
  onDemand: boolean;
  sourceNote?: string | null;
};

// "critical" is never shown for a study (lib/schemas displaySeverity), so it is not a filter.
const FILTERABLE = SEVERITIES.filter((s) => s !== "none" && s !== "info" && s !== "critical").reverse();

type SortKey = "date" | "severity" | "cited" | "lines" | "title";
const SORTS: Record<SortKey, string> = {
  date: "Publication date",
  severity: "Severity",
  cited: "Cited by (OpenAlex)",
  lines: "Number of cell lines",
  title: "Title",
};
// Natural first direction for each key: newest, most severe, most cited, most lines, A to Z.
const DEFAULT_DESC: Record<SortKey, boolean> = { date: true, severity: true, cited: true, lines: true, title: false };

const ALL = "all";
const byDate = (a: TableRow, b: TableRow) => (a.date ?? "").localeCompare(b.date ?? "");

function compare(key: SortKey, a: TableRow, b: TableRow) {
  switch (key) {
    case "date":
      return byDate(a, b);
    case "severity":
      return SEVERITIES.indexOf(a.severity) - SEVERITIES.indexOf(b.severity) || byDate(a, b);
    case "cited":
      return (a.citedBy ?? -1) - (b.citedBy ?? -1) || byDate(a, b);
    case "lines":
      return a.lines.length - b.lines.length || byDate(a, b);
    case "title":
      return a.title.localeCompare(b.title);
  }
}

const field = "rounded-lg border border-rule-strong bg-surface px-2.5 py-2 text-sm text-ink focus:border-brand/50 focus:outline-none";
// No right padding here: globals.css reserves room for the chevron on every select.
const selectField = "w-full rounded-lg border border-rule-strong bg-surface py-2 pl-3 text-sm text-ink focus:border-brand/50 focus:outline-none";

function Select({ label, value, onChange, children }: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  children: React.ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1 text-xs text-muted">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)} className={selectField}>
        {children}
      </select>
    </label>
  );
}

function Toggle({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2 text-sm text-ink-2">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-4 accent-brand" />
      {children}
    </label>
  );
}

export function LedgerTable({ rows }: { rows: TableRow[] }) {
  const [q, setQ] = useState("");
  const [sev, setSev] = useState<Severity | typeof ALL>(ALL);
  const [source, setSource] = useState(ALL);
  const [tier, setTier] = useState<Tier | typeof ALL>(ALL);
  const [line, setLine] = useState(ALL);
  const [year, setYear] = useState(ALL);
  const [found, setFound] = useState<"general" | "targeted" | typeof ALL>(ALL);
  const [strOnly, setStrOnly] = useState(false);
  const [idOnly, setIdOnly] = useState(false);
  const [sort, setSort] = useState<SortKey>("date");
  const [desc, setDesc] = useState(true);

  // Options are built from the data, each with its count over all rows.
  const options = useMemo(() => {
    const tally = (keys: string[]) => {
      const m = new Map<string, number>();
      keys.forEach((k) => m.set(k, (m.get(k) ?? 0) + 1));
      return m;
    };
    return {
      sources: [...tally(rows.map((r) => r.source))].sort((a, b) => b[1] - a[1]),
      lines: [...tally(rows.flatMap((r) => r.lines))].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
      years: [...tally(rows.map((r) => r.date?.slice(0, 4) ?? "unknown"))].sort((a, b) => b[0].localeCompare(a[0])),
      tiers: TIERS.map((t) => [t, rows.filter((r) => r.tiers.includes(t)).length] as const),
    };
  }, [rows]);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const out = rows.filter(
      (r) =>
        (sev === ALL || r.severity === sev) &&
        (source === ALL || r.source === source) &&
        (tier === ALL || r.tiers.includes(tier)) &&
        (line === ALL || r.lines.includes(line)) &&
        (year === ALL || (r.date?.slice(0, 4) ?? "unknown") === year) &&
        (found === ALL || r.targeted === (found === "targeted")) &&
        (!strOnly || r.strClaim) &&
        (!idOnly || r.idCheck) &&
        (!needle ||
          r.title.toLowerCase().includes(needle) ||
          r.doi?.includes(needle) ||
          r.lines.some((l) => l.toLowerCase().includes(needle))),
    );
    const dir = desc ? -1 : 1;
    return out.sort((a, b) => dir * compare(sort, a, b));
  }, [rows, q, sev, source, tier, line, year, found, strOnly, idOnly, sort, desc]);

  const active = q !== "" || sev !== ALL || source !== ALL || tier !== ALL || line !== ALL || year !== ALL || found !== ALL || strOnly || idOnly;
  const reset = () => {
    setQ(""); setSev(ALL); setSource(ALL); setTier(ALL); setLine(ALL); setYear(ALL); setFound(ALL); setStrOnly(false); setIdOnly(false);
  };
  const sortBy = (k: SortKey) => {
    if (k === sort) setDesc(!desc);
    else { setSort(k); setDesc(DEFAULT_DESC[k]); }
  };
  const count = (s: Severity) => rows.filter((r) => r.severity === s).length;
  const strCount = rows.filter((r) => r.strClaim).length;
  const idCount = rows.filter((r) => r.idCheck).length;

  // Sortable column header; aria-sort tells screen readers the current order.
  const Th = ({ k, children, className = "" }: { k: SortKey; children: React.ReactNode; className?: string }) => (
    <th scope="col" aria-sort={sort === k ? (desc ? "descending" : "ascending") : "none"} className={`whitespace-nowrap py-2 pr-4 font-normal ${className}`}>
      <button type="button" onClick={() => sortBy(k)} className={`inline-flex items-center gap-1 hover:text-ink ${sort === k ? "text-ink" : ""}`}>
        {children}
        {sort === k && (desc ? <ArrowDown className="size-3" aria-hidden /> : <ArrowUp className="size-3" aria-hidden />)}
      </button>
    </th>
  );

  return (
    <div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className="flex-1">
          <span className="sr-only">Search by title, DOI or cell line</span>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search title, DOI or cell line"
            className="w-full rounded-xl border border-rule bg-surface px-3.5 py-2.5 text-sm shadow-card focus:border-brand/50 focus:outline-none"
          />
        </label>
        <div className="flex items-end gap-2">
          <Select label="Sort by" value={sort} onChange={(v) => { setSort(v as SortKey); setDesc(DEFAULT_DESC[v as SortKey]); }}>
            {(Object.keys(SORTS) as SortKey[]).map((k) => <option key={k} value={k}>{SORTS[k]}</option>)}
          </Select>
          <button
            type="button"
            onClick={() => setDesc(!desc)}
            className={`${field} inline-flex items-center gap-1.5`}
            aria-label={desc ? "Descending order, switch to ascending" : "Ascending order, switch to descending"}
          >
            {desc ? <ArrowDown className="size-4" aria-hidden /> : <ArrowUp className="size-4" aria-hidden />}
            {sort === "title" ? (desc ? "Z–A" : "A–Z") : sort === "date" ? (desc ? "Newest first" : "Oldest first") : desc ? "High to low" : "Low to high"}
          </button>
        </div>
      </div>

      <div role="group" aria-label="Filter by severity" className="mt-4 flex flex-wrap gap-2 text-sm">
        {([ALL, ...FILTERABLE] as const).map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={sev === s}
            onClick={() => setSev(s)}
            className={`rounded-full border px-3 py-1 ${sev === s ? "border-brand bg-brand text-white" : "border-rule bg-surface text-ink-2 hover:border-brand/40"}`}
          >
            {s === ALL ? `All (${rows.length})` : `${SEVERITY[s]} (${count(s)})`}
          </button>
        ))}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <Select label="Source" value={source} onChange={setSource}>
          <option value={ALL}>All sources</option>
          {options.sources.map(([s, n]) => <option key={s} value={s}>{s} ({n})</option>)}
        </Select>
        <Select label="ICLAC v14 status" value={tier} onChange={(v) => setTier(v as Tier | typeof ALL)}>
          <option value={ALL}>All statuses</option>
          {options.tiers.map(([t, n]) => <option key={t} value={t}>{TIER[t].long} ({n})</option>)}
        </Select>
        <Select label="Cell line" value={line} onChange={setLine}>
          <option value={ALL}>All cell lines</option>
          {options.lines.map(([l, n]) => <option key={l} value={l}>{l} ({n})</option>)}
        </Select>
        <Select label="Year" value={year} onChange={setYear}>
          <option value={ALL}>All years</option>
          {options.years.map(([y, n]) => <option key={y} value={y}>{y === "unknown" ? "Date unknown" : y} ({n})</option>)}
        </Select>
        <Select label="How it was found" value={found} onChange={(v) => setFound(v as typeof found)}>
          <option value={ALL}>Any</option>
          <option value="general">{SELECTION.general} ({rows.filter((r) => !r.targeted).length})</option>
          <option value="targeted">{SELECTION.targeted} ({rows.filter((r) => r.targeted).length})</option>
        </Select>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2">
        <Toggle checked={strOnly} onChange={setStrOnly}>
          <span title={FLAG.IMPOSSIBLE_STR_CLAIM}>STR claim: contradiction to verify ({strCount})</span>
        </Toggle>
        <Toggle checked={idOnly} onChange={setIdOnly}>
          <span title={FLAG.HOMONYM_VERIFY_ID}>Cell line identity to confirm ({idCount})</span>
        </Toggle>
        <span className="ml-auto flex items-center gap-3 text-sm text-muted" aria-live="polite">
          Showing {shown.length} of {rows.length}
          {active && (
            <button type="button" onClick={reset} className="inline-flex items-center gap-1 text-brand-strong hover:underline">
              <RotateCcw className="size-3.5" aria-hidden /> Reset filters
            </button>
          )}
        </span>
      </div>

      <div className="card mt-4 overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm [&_td:first-child]:pl-5 [&_th:first-child]:pl-5 [&_td:last-child]:pr-5 [&_th:last-child]:pr-5">
          <caption className="sr-only">Flagged studies</caption>
          <thead>
            <tr className="border-b border-rule bg-paper/60 text-xs text-muted">
              <Th k="date">Published</Th>
              <Th k="severity">Severity</Th>
              <Th k="lines">Cell lines</Th>
              <Th k="title">Article</Th>
              <Th k="cited" className="text-right">
                <span title={`OpenAlex cited_by_count: ${OPENALEX_LABEL}`}>Cited by*</span>
              </Th>
              <th scope="col" className="py-2 font-normal"><span className="sr-only">Report</span></th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.id} className="border-b border-rule align-middle hover:bg-surface">
                <td className="whitespace-nowrap py-3 pr-4 font-mono text-xs text-muted">{formatDate(r.date)}</td>
                <td className="py-3 pr-4"><SeverityMark severity={r.severity} /></td>
                <td className="py-3 pr-4 font-mono text-[13px]">{r.lines.join(", ")}</td>
                <td className="py-3 pr-4">
                  {r.url ? (
                    <a
                      href={r.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group text-[15px] font-medium text-ink hover:text-brand-strong"
                    >
                      {r.title}
                      <ExternalLink className="ml-1 inline size-3.5 align-[-2px] text-muted group-hover:text-brand-strong" aria-hidden />
                      <span className="sr-only"> (opens the article in a new tab)</span>
                    </a>
                  ) : (
                    <span className="text-[15px] font-medium text-ink">{r.title}</span>
                  )}
                  <span className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-muted">
                    <span>{r.source}</span>
                    {r.onDemand && <span title={ON_DEMAND.publicNotice}>· {ON_DEMAND.badge}, not human-reviewed</span>}
                    {r.sourceNote && <span>· {r.sourceNote}</span>}
                    {r.strClaim && <span className="text-sev-high">· STR contradiction to verify</span>}
                    {r.idCheck && <span>· identity to confirm</span>}
                  </span>
                </td>
                <td className="whitespace-nowrap py-3 pr-4 text-right font-mono text-xs tnum">
                  {r.citedBy === null ? (
                    <span className="text-muted">n/a</span>
                  ) : r.openalexUrl ? (
                    <a href={r.openalexUrl} target="_blank" rel="noopener noreferrer" className="text-ink-2 hover:text-brand-strong">
                      {r.citedBy}
                    </a>
                  ) : (
                    r.citedBy
                  )}
                </td>
                <td className="py-3 text-right">
                  <Link href={`/report/${encodeURIComponent(r.id)}`} className="btn whitespace-nowrap">
                    View report
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {shown.length === 0 && <p className="py-6 text-sm text-ink-2">No flagged study matches these filters.</p>}
      <p className="mt-3 text-xs text-muted">
        * Cited by: <a href={SOURCES.openalex.url} className="underline hover:text-ink">OpenAlex</a> cited_by_count,{" "}
        {OPENALEX_LABEL}. Retrieved at scan time.
      </p>
    </div>
  );
}
