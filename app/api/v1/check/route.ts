// GET /api/v1/check: the public, read-only REST API (user decision 2026-12-13, "For editors & API").
//   ?doi=10.xxxx/...   ?pmid=12345678   ?pmcid=PMC123   ?input=<link or identifier>   -> paper diagnostic
//   ?cell=<name, accession or catalogue number>                                       -> cell line diagnostic
// The paper check is the same service as the check bar (lib/audits/service.ts): a known paper answers at
// once; a new one runs the engine under the same quotas (10 new analyses per hour per client, 300 per day
// for the site) and is added to the public ledger as "on request, not human-reviewed". Errors keep the
// site's shape {error, code, retryable, paper_url?}. Cross-origin reads are allowed (GET only).
import { NextResponse, type NextRequest } from "next/server";
import { cellPayload, paperPayload, API_VERSION, type Precision } from "@/lib/api-v1";
import { auditFromInput } from "@/lib/audits/service";
import { getLiveReport } from "@/lib/audits/store";
import { loadCellIndex } from "@/lib/cell-lines";
import { buildSearchIndex, exactHits, search, type SearchIndex } from "@/lib/cell-search";
import { siteUrl } from "@/lib/mail/resend";
import { findReport, loadReports } from "@/lib/reports";
import blindV2 from "@/data/validation_metrics_v3.json";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};
const PAPER_KEYS = ["doi", "pmid", "pmcid", "input"] as const;
const USAGE =
  "Give exactly one of: doi, pmid, pmcid, input (a paper link or identifier), or cell (a cell line name, Cellosaurus accession or catalogue number). Example: /api/v1/check?doi=10.1371/journal.pone.0186281 or /api/v1/check?cell=SMMC-7721";

function reply(body: unknown, status = 200, extra: Record<string, string> = {}) {
  return NextResponse.json(body, { status, headers: { ...CORS, "Cache-Control": "no-store", ...extra } });
}
const fail = (status: number, error: string, code = "invalid_input") =>
  reply({ api_version: API_VERSION, error, code, retryable: status >= 500 }, status);

function clientIp(req: NextRequest) {
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || req.headers.get("x-real-ip") || "unknown";
}

let searchIndex: SearchIndex | null = null;
function cellIndex(): SearchIndex | null {
  if (searchIndex) return searchIndex;
  const r = loadCellIndex();
  if (r.state !== "ok") return null;
  searchIndex = buildSearchIndex(r.data.lines);
  return searchIndex;
}

// Headline precision = engine v2 (production) on the blind sample labelled after the v3 freeze
// (data/validation_metrics_v3.json, scripts/evaluate_v3.py): 48/52. Falls back to the first sample (35/38).
function precision(): Precision {
  const b = blindV2.precision?.v2_all;
  if (b && typeof b.k === "number" && typeof b.n === "number") {
    return { k: b.k, n: b.n, rate: b.rate ?? null, wilson95: (b.wilson95 as [number, number]) ?? null };
  }
  const r = loadReports();
  const pr = r.state === "ok" ? r.data.meta.honesty?.precision_recall : null;
  if (!pr || typeof pr === "string") return null;
  const p = pr.detection_precision.all_detections_A1_A2;
  return { k: p.k, n: p.n, rate: p.rate, wilson95: p.wilson95 };
}

export function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS });
}

export async function GET(req: NextRequest) {
  const q = new URL(req.url).searchParams;
  const given = [...PAPER_KEYS, "cell"].filter((k) => (q.get(k) ?? "").trim() !== "");
  if (given.length !== 1) return fail(400, USAGE);
  const key = given[0];
  const value = q.get(key)!.trim();
  if (value.length > 400) return fail(400, "The value is too long.");
  const site = siteUrl(new URL(req.url).origin);

  if (key === "cell") {
    if (value.length > 100) return fail(400, "The cell line name is too long.");
    const ix = cellIndex();
    if (!ix) return fail(503, "The cell line database could not be loaded.", "database_unavailable");
    const hits = exactHits(ix, value);
    const suggestions = hits.length ? [] : search(ix, value, 5);
    // Static data: cacheable at the edge for an hour.
    return reply(cellPayload(value, hits, suggestions, { siteUrl: site }), 200, { "Cache-Control": "public, s-maxage=3600" });
  }

  const input = key === "input" ? value : `${key}:${value}`;
  try {
    const res = await auditFromInput(input, clientIp(req));
    if (res.status !== 200) return reply({ api_version: API_VERSION, ...res.body }, res.status, res.headers);
    const id = String(res.body.id);
    const r = loadReports();
    const rep = (r.state === "ok" ? findReport(r.data, id) : undefined) ?? (await getLiveReport(id));
    if (!rep) return fail(502, "The report was created but could not be read back. Try again in a minute.", "upstream_error");
    return reply(paperPayload(rep, { siteUrl: site, precision: precision(), existing: Boolean(res.body.existing) }));
  } catch (e) {
    console.error("[api/v1/check]", e instanceof Error ? e.message : e);
    return fail(500, "The check failed unexpectedly. Try again later.", "server_error");
  }
}
