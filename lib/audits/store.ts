// Reports added by visitors (on-demand checks). Same store as the admin contacts (Upstash Redis on Vercel,
// a local JSON file in development): public/reports.json cannot be written at runtime on Vercel.
//  - public reports (from a DOI / PMID / link): hash "cellledger:audits", listed in the ledger, never expire.
//  - private reports (from a PDF): a key with a random id, 30-day expiry, never listed.
// Everything read back is validated with the report schema; an entry that does not validate is ignored.
import "server-only";
import { createHash } from "node:crypto";
import { backend, StoreUnavailable } from "@/lib/contacts/store";
import { report, type Report } from "@/lib/schemas";

const AUDITS = "cellledger:audits";
const KEYS = "cellledger:audit-keys"; // "doi:10.x/y" | "pmid:123" | "pmcid:PMC1" | "ppr:PPR1" -> report id
const PDF_KEY = (id: string) => `cellledger:pdf:${id}`;
const PDF_TTL_S = 30 * 24 * 60 * 60;

export const LIMITS = {
  perIpPerHour: 10,
  perDay: 300, // new analyses, all visitors together
  maxPublicReports: 400, // keeps the ledger read (one HGETALL) small
} as const;

export { StoreUnavailable };

function parse(raw: string | null): Report | null {
  if (!raw) return null;
  try {
    const p = report.safeParse(JSON.parse(raw));
    return p.success ? p.data : null;
  } catch {
    return null;
  }
}

/** Public on-demand reports, newest first. Returns [] (never throws) when the store is down, so pages still render. */
export async function liveReports(): Promise<Report[]> {
  try {
    const all = await backend().hall(AUDITS);
    return Object.values(all)
      .map(parse)
      .filter((r): r is Report => r !== null)
      .sort((a, b) => (b.added_at ?? "").localeCompare(a.added_at ?? ""));
  } catch {
    return [];
  }
}

export async function getLiveReport(id: string): Promise<Report | null> {
  try {
    const b = backend();
    if (id.startsWith("pdf_")) return parse(await b.cacheGet(PDF_KEY(id)));
    if (id.startsWith("od_")) return parse(await b.hget(AUDITS, id));
  } catch {
    /* store down: the page shows "not found" */
  }
  return null;
}

export const identifierKeys = (r: Pick<Report, "doi" | "pmid" | "pmcid" | "europepmc_id" | "preprint_doi">) =>
  [
    r.doi ? `doi:${r.doi.toLowerCase()}` : null,
    // a preprint answered with its published version: the preprint DOI must open the same report
    r.preprint_doi ? `doi:${r.preprint_doi.toLowerCase()}` : null,
    r.pmid ? `pmid:${r.pmid}` : null,
    r.pmcid ? `pmcid:${r.pmcid.toUpperCase()}` : null,
    r.europepmc_id && /^PPR/i.test(r.europepmc_id) ? `ppr:${r.europepmc_id.toUpperCase()}` : null,
  ].filter((k): k is string => k !== null);

/** The id of an already stored public report for this identifier key, if any. */
export async function findLiveId(key: string): Promise<string | null> {
  return backend().hget(KEYS, key);
}

export async function savePublicReport(r: Report): Promise<void> {
  const b = backend();
  if ((await b.hcount(AUDITS)) >= LIMITS.maxPublicReports) {
    throw new StoreUnavailable("The database of on-demand reports is full. Please contact the maintainers.");
  }
  await b.hput(AUDITS, r.id, JSON.stringify(r));
  for (const k of identifierKeys(r)) await b.hput(KEYS, k, r.id);
}

export async function savePrivateReport(r: Report): Promise<void> {
  await backend().cacheSet(PDF_KEY(r.id), JSON.stringify(r), PDF_TTL_S);
}

// --- quotas and locks ---------------------------------------------------------------------------
const ipHash = (ip: string) => createHash("sha256").update(ip).digest("hex").slice(0, 24);

/** Counts one new analysis for this visitor. false = over the hourly limit (or the global daily cap). */
export async function takeQuota(ip: string): Promise<{ ok: true } | { ok: false; reason: "ip" | "day"; retryAfterS: number }> {
  const b = backend();
  const n = await b.incr(`cellledger:audit-ip:${ipHash(ip)}`, 3600);
  if (n > LIMITS.perIpPerHour) return { ok: false, reason: "ip", retryAfterS: 3600 };
  const day = await b.incr(`cellledger:audit-day:${new Date().toISOString().slice(0, 10)}`, 26 * 3600);
  if (day > LIMITS.perDay) return { ok: false, reason: "day", retryAfterS: 3600 };
  return { ok: true };
}

/** One analysis of the same paper at a time; a second click gets "already running". */
export async function withAuditLock<T>(key: string, fn: () => Promise<T>): Promise<T | "locked"> {
  const b = backend();
  const k = `cellledger:lock:audit:${key}`;
  if (!(await b.lock(k, 90))) return "locked";
  try {
    return await fn();
  } finally {
    await b.unlock(k).catch(() => {});
  }
}

// --- known failures -----------------------------------------------------------------------------
// A paper with no open full text (or not indexed yet) gives the same answer for hours. Remembering it answers
// a second try at once and without using the visitor's quota. Source errors (slow, down) are never kept.
export type KnownFailure = { status: number; error: string; code: string; paper_url?: string };
// v2 (2026-12-13): bioRxiv/medRxiv PDFs and published versions are now read, so failures remembered by the
// previous fetcher ("no open full text") must not answer for it.
// v3 (2026-12-13): PDF line numbers are read better (front-matter resync), so "no Methods" answers of the
// previous parser must not answer for it. Bump this whenever fetching or Methods detection changes.
const FAIL_KEY = (key: string) => `cellledger:audit-fail:v3:${key}`;
export const FAILURE_TTL_S: Record<string, number> = {
  no_open_fulltext: 24 * 3600,
  no_methods: 24 * 3600,
  not_found: 6 * 3600,
  not_indexed: 6 * 3600,
};

export async function getKnownFailure(key: string): Promise<KnownFailure | null> {
  try {
    const raw = await backend().cacheGet(FAIL_KEY(key));
    if (!raw) return null;
    const v = JSON.parse(raw) as KnownFailure & { until?: number };
    // the local file store ignores TTLs: the expiry is also kept in the value
    if (typeof v.until === "number" && v.until < Date.now()) return null;
    if (typeof v.status !== "number" || typeof v.error !== "string" || typeof v.code !== "string") return null;
    return { status: v.status, error: v.error, code: v.code, paper_url: v.paper_url };
  } catch {
    return null; // a cache problem never blocks an analysis
  }
}

export async function saveKnownFailure(key: string, f: KnownFailure): Promise<void> {
  const ttl = FAILURE_TTL_S[f.code];
  if (!ttl) return;
  try {
    await backend().cacheSet(FAIL_KEY(key), JSON.stringify({ ...f, until: Date.now() + ttl * 1000 }), ttl);
  } catch {
    /* not critical */
  }
}
