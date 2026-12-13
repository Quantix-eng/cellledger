// Reads and validates public/reports.json (server side only, at build or request time).
// Never shows stale or invalid data as current: callers get an explicit state.
import "server-only";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { cache } from "react";
import { readOnce } from "./file-memo";
import { reportsFile, SCHEMA_VERSION, SEVERITIES, type Report, type ReportsFile } from "./schemas";

export type ReportsState =
  | { state: "ok"; data: ReportsFile }
  | { state: "missing" }
  | { state: "invalid"; reason: string };

// The reads are excluded from automatic file tracing (otherwise the whole repo, incl. raw data, would be
// traced). Static pages read the file at build time; the dynamic ones (/report/[id], /admin, API routes)
// read it at request time and get it through outputFileTracingIncludes in next.config.ts.
// CELLLEDGER_REPORTS_PATH lets a developer point at a local fixture outside the repo.
// The auto-sync commits everything in the repo, so fixtures must never live in public/.
function reportsPath() {
  return process.env.CELLLEDGER_REPORTS_PATH || path.join(process.cwd(), "public", "reports.json");
}

export const loadReports = cache((): ReportsState => {
  const p = reportsPath();
  return readOnce(`reports:${p}`, () => readReports(p));
});

function readReports(p: string): ReportsState {
  if (!existsSync(/*turbopackIgnore: true*/ p)) return { state: "missing" };
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(/*turbopackIgnore: true*/ p, "utf-8"));
  } catch {
    return { state: "invalid", reason: "reports.json is not valid JSON." };
  }
  const version = (raw as { meta?: { schema_version?: unknown } })?.meta?.schema_version;
  if (version !== SCHEMA_VERSION) {
    return { state: "invalid", reason: `Schema version ${String(version)} found, ${SCHEMA_VERSION} expected.` };
  }
  const parsed = reportsFile.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return { state: "invalid", reason: `${first.path.join(".")}: ${first.message}` };
  }
  return { state: "ok", data: parsed.data };
}

export const sevRank = (r: Pick<Report, "severity">) => SEVERITIES.indexOf(r.severity);

/** OpenAlex coverage of the published reports, for the method page. Measured, never typed by hand. */
export function citationCoverage(data: ReportsFile) {
  const total = data.reports.length;
  const counts = data.reports
    .map((r) => (r.openalex?.status === "ok" ? r.openalex.cited_by_count : null))
    .filter((c): c is number => c != null)
    .sort((a, b) => a - b);
  const n = counts.length;
  const median = n ? (n % 2 ? counts[(n - 1) / 2] : (counts[n / 2 - 1] + counts[n / 2]) / 2) : null;
  const dates = data.reports.map((r) => r.openalex?.retrieved_at?.slice(0, 10)).filter((d): d is string => !!d).sort();
  return { total, found: n, zero: counts.filter((c) => c === 0).length, median, max: n ? counts[n - 1] : null,
    from: dates[0] ?? null, to: dates[dates.length - 1] ?? null };
}

/** Reports with at least one counted finding (excludes clean papers and criticism-only mentions). */
export function flagged(data: ReportsFile) {
  return data.reports.filter((r) => r.severity !== "none" && r.severity !== "info");
}

/** The scan plus the reports visitors added (lib/audits). The scan file is never modified. */
export function withLive(data: ReportsFile, live: Report[]): ReportsFile {
  const have = new Set(data.reports.map((r) => r.id));
  return { ...data, reports: [...data.reports, ...live.filter((r) => !have.has(r.id))] };
}

/** When a report entered the ledger: the time a visitor added it, else the paper's own date (scan). */
const enteredAt = (r: Report) => r.added_at ?? r.date ?? "";

/** Most recently detected first (on-demand: when it was added), then most severe. */
export function latestFlagged(data: ReportsFile, n: number) {
  return [...flagged(data)]
    .sort((a, b) => enteredAt(b).localeCompare(enteredAt(a)) || sevRank(b) - sevRank(a))
    .slice(0, n);
}

export function findReport(data: ReportsFile, id: string) {
  return data.reports.find((r) => r.id === id);
}

/** Counted findings first; criticism-only mentions last. */
export function countedFindings(r: Report) {
  return r.findings.filter((f) => f.severity !== "info");
}
