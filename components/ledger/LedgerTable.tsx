"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { SEVERITY } from "@/lib/copy";
import { formatDate } from "@/lib/format";
import { SEVERITIES, type Severity } from "@/lib/schemas";
import { SeverityMark } from "./SeverityMark";

export type TableRow = {
  id: string;
  title: string;
  server: string;
  date: string | null;
  doi: string | null;
  severity: Severity;
  lines: string[];
};

const FILTERABLE = SEVERITIES.filter((s) => s !== "none" && s !== "info").reverse();

export function LedgerTable({ rows }: { rows: TableRow[] }) {
  const [q, setQ] = useState("");
  const [sev, setSev] = useState<Severity | "all">("all");
  const [sort, setSort] = useState<"date" | "severity">("date");

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const out = rows.filter(
      (r) =>
        (sev === "all" || r.severity === sev) &&
        (!needle ||
          r.title.toLowerCase().includes(needle) ||
          r.doi?.includes(needle) ||
          r.lines.some((l) => l.toLowerCase().includes(needle))),
    );
    return out.sort((a, b) =>
      sort === "date"
        ? (b.date ?? "").localeCompare(a.date ?? "")
        : SEVERITIES.indexOf(b.severity) - SEVERITIES.indexOf(a.severity) || (b.date ?? "").localeCompare(a.date ?? ""),
    );
  }, [rows, q, sev, sort]);

  const count = (s: Severity) => rows.filter((r) => r.severity === s).length;

  return (
    <div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <label className="flex-1">
          <span className="sr-only">Search by title, DOI or cell line</span>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search title, DOI or cell line"
            className="w-full rounded-xl border border-rule bg-surface px-3.5 py-2.5 text-sm shadow-card focus:border-brand/50 focus:outline-none"
          />
        </label>
        <label className="flex items-center gap-2 text-sm text-muted">
          Sort
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as "date" | "severity")}
            className="rounded-md border border-rule-strong bg-surface px-2 py-2 text-ink"
          >
            <option value="date">Newest first</option>
            <option value="severity">Most severe first</option>
          </select>
        </label>
      </div>

      <div role="group" aria-label="Filter by severity" className="mt-4 flex flex-wrap gap-2 text-sm">
        {(["all", ...FILTERABLE] as const).map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={sev === s}
            onClick={() => setSev(s)}
            className={`rounded-full border px-3 py-1 ${sev === s ? "border-brand bg-brand text-white" : "border-rule bg-surface text-ink-2 hover:border-brand/40"}`}
          >
            {s === "all" ? `All (${rows.length})` : `${SEVERITY[s]} (${count(s)})`}
          </button>
        ))}
      </div>

      <div className="card mt-6 overflow-x-auto">
      <table className="w-full border-collapse text-left text-sm [&_td:first-child]:pl-5 [&_th:first-child]:pl-5 [&_td:last-child]:pr-5">
        <caption className="sr-only">Flagged preprints</caption>
        <thead>
          <tr className="border-b border-rule bg-paper/60 text-xs text-muted">
            <th scope="col" className="py-2 pr-4 font-normal">Posted</th>
            <th scope="col" className="py-2 pr-4 font-normal">Severity</th>
            <th scope="col" className="py-2 pr-4 font-normal">Cell lines</th>
            <th scope="col" className="py-2 font-normal">Preprint</th>
          </tr>
        </thead>
        <tbody>
          {shown.map((r) => (
            <tr key={r.id} className="border-b border-rule align-baseline hover:bg-surface">
              <td className="whitespace-nowrap py-3 pr-4 font-mono text-xs text-muted">{formatDate(r.date)}</td>
              <td className="py-3 pr-4"><SeverityMark severity={r.severity} /></td>
              <td className="py-3 pr-4 font-mono text-[13px]">{r.lines.join(", ")}</td>
              <td className="py-3">
                <Link href={`/report/${encodeURIComponent(r.id)}`} className="text-[15px] font-medium text-ink hover:text-brand-strong">
                  {r.title}
                </Link>
                <span className="block text-xs text-muted">{r.server}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      {shown.length === 0 && <p className="py-6 text-sm text-ink-2">No flagged preprint matches this search.</p>}
    </div>
  );
}
