// The on-demand audit: validate -> reuse a stored report -> quota -> engine -> validate -> store.
// Returns {status, body} for the route to send. Every failure has a clear 4xx/5xx message, never a stack trace.
import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { loadReports } from "@/lib/reports";
import { parsePaperInput, type PaperRef } from "@/lib/parse-input";
import { report, type Report } from "@/lib/schemas";
import { runEngine } from "./engine";
import {
  findLiveId,
  getKnownFailure,
  identifierKeys,
  saveKnownFailure,
  savePrivateReport,
  savePublicReport,
  StoreUnavailable,
  takeQuota,
  withAuditLock,
} from "./store";

export type AuditResult = { status: number; body: Record<string, unknown>; headers?: Record<string, string> };

// Every error body: {error, code, retryable, paper_url?}. The page picks its action from `code`
// (upload the PDF, try again...), never from the wording.
type ErrExtra = { code?: string; retryable?: boolean; paper_url?: string; headers?: Record<string, string> };
const err = (status: number, error: string, extra: ErrExtra = {}): AuditResult => ({
  status,
  body: {
    error,
    code: extra.code ?? (status >= 500 ? "server_error" : "invalid_input"),
    retryable: extra.retryable ?? status >= 500,
    ...(extra.paper_url ? { paper_url: extra.paper_url } : {}),
  },
  headers: extra.headers,
});

// Links the engine builds for "open the paper and download its PDF". Only these sites are passed on.
const PAPER_URL = /^https:\/\/(doi\.org|pmc\.ncbi\.nlm\.nih\.gov|pubmed\.ncbi\.nlm\.nih\.gov|europepmc\.org|www\.biorxiv\.org|www\.medrxiv\.org)\/[^\s"<>]{1,250}$/;
const safePaperUrl = (u: unknown) => (typeof u === "string" && PAPER_URL.test(u) ? u : undefined);

const PDF_LIMITS = { maxBlocks: 3000, maxTotalChars: 400_000, maxTitle: 160 };

function refKey(ref: PaperRef) {
  return `${ref.kind}:${ref.value}`;
}

/** A report already in public/reports.json for this identifier (the offline scan), if any. */
function findScanned(ref: PaperRef): string | null {
  const r = loadReports();
  if (r.state !== "ok") return null;
  const hit = r.data.reports.find((x) =>
    ref.kind === "doi" ? x.doi?.toLowerCase() === ref.value
    : ref.kind === "pmid" ? x.pmid === ref.value
    : ref.kind === "pmcid" ? x.pmcid?.toUpperCase() === ref.value
    : x.europepmc_id?.toUpperCase() === ref.value,
  );
  return hit?.id ?? null;
}

function liveId(rep: Report) {
  const base = rep.pmcid || rep.europepmc_id || rep.pmid || createHash("sha1").update(rep.doi ?? rep.title ?? "").digest("hex").slice(0, 10);
  return `od_${String(base).replace(/[^A-Za-z0-9_.-]/g, "_").slice(0, 60)}`;
}

function parseEngineReport(body: unknown): Report | null {
  const p = report.safeParse(body);
  return p.success ? p.data : null;
}

function storeError(e: unknown): AuditResult {
  console.error("[audit] store", e instanceof Error ? e.message : e);
  if (e instanceof StoreUnavailable) return err(503, e.message, { code: "store_unavailable" });
  return err(503, "The report database is not available right now. Try again later.", { code: "store_unavailable" });
}

/** Maps what the engine said to what the visitor reads. Messages written by the engine are already clear texts. */
function engineFailure(status: number, body: unknown): AuditResult {
  const b = (body ?? {}) as { error?: unknown; code?: unknown; retryable?: unknown; paper_url?: unknown };
  const text = typeof b.error === "string" && b.error ? b.error : "The analysis failed. Try again later.";
  const code = typeof b.code === "string" && /^[a-z_]{1,40}$/.test(b.code) ? b.code : undefined;
  const extra: ErrExtra = { code, retryable: typeof b.retryable === "boolean" ? b.retryable : undefined, paper_url: safePaperUrl(b.paper_url) };
  if (status === 401) return err(503, "The analysis engine is not configured on this deployment yet.", { code: "engine_unavailable", retryable: false });
  if (status >= 400 && status < 500) return err(status, text, extra);
  return err(status === 504 ? 504 : status === 503 ? 503 : 502, text, { ...extra, retryable: extra.retryable ?? true });
}

function refresh(id: string) {
  revalidatePath("/");
  revalidatePath("/dashboard");
  revalidatePath(`/report/${id}`);
}

export async function auditFromInput(input: unknown, ip: string): Promise<AuditResult> {
  if (typeof input !== "string") return err(400, "Paste a link, a DOI or a PubMed ID.");
  const parsed = parsePaperInput(input);
  if (!parsed.ok) return err(400, parsed.message);
  const ref = parsed.ref;

  // 1. Already known: the offline scan, or an earlier on-demand check. No quota used.
  const scanned = findScanned(ref);
  if (scanned) return { status: 200, body: { id: scanned, existing: true } };
  try {
    const known = await findLiveId(refKey(ref));
    if (known) return { status: 200, body: { id: known, existing: true } };
    // Already tried and nothing to analyse (no open full text...): same answer, at once, no quota used.
    const failed = await getKnownFailure(refKey(ref));
    if (failed) return err(failed.status, failed.error, { code: failed.code, retryable: false, paper_url: safePaperUrl(failed.paper_url) });

    // 2. Quota, then one analysis per paper at a time.
    const q = await takeQuota(ip);
    if (!q.ok) {
      return err(
        429,
        q.reason === "ip"
          ? "You have reached the limit of 10 new analyses per hour. Reports already in the ledger can still be opened."
          : "The site reached its daily limit of new analyses. Try again tomorrow.",
        { code: "quota", retryable: true, headers: { "Retry-After": String(q.retryAfterS) } },
      );
    }
    const out = await withAuditLock(refKey(ref), async (): Promise<AuditResult> => {
      const ans = await runEngine({ kind: ref.kind, value: ref.value });
      if (ans.status !== 200) {
        const f = engineFailure(ans.status, ans.body);
        if (f.body.retryable === false && typeof f.body.code === "string" && typeof f.body.error === "string") {
          await saveKnownFailure(refKey(ref), { status: f.status, error: f.body.error, code: f.body.code, paper_url: f.body.paper_url as string | undefined });
        }
        return f;
      }
      const rep = parseEngineReport(ans.body);
      if (!rep) return err(502, "The analysis engine returned a report that did not pass validation, so it was not saved.");
      // The engine must answer for the paper that was asked for, otherwise nothing is stored.
      const keys = identifierKeys(rep);
      // (identifierKeys includes preprint_doi: a preprint answered with its published version is accepted)
      if (!keys.includes(refKey(ref)) && !(ref.kind === "ppr" && rep.europepmc_id?.toUpperCase() === ref.value)) {
        return err(502, "The analysis engine answered for a different paper, so the report was not saved.");
      }
      const server = rep.doc_type === "journal_article" ? null : rep.server; // same convention as the scan: journals carry no server
      const final: Report = { ...rep, server, id: liveId(rep), origin: "on_demand", added_at: new Date().toISOString() };
      // A paper reached through two identifiers (DOI then PMID) must not be stored twice.
      for (const k of identifierKeys(final)) {
        const other = await findLiveId(k);
        if (other) return { status: 200, body: { id: other, existing: true } };
      }
      await savePublicReport(final);
      refresh(final.id);
      return { status: 200, body: { id: final.id, existing: false } };
    });
    if (out === "locked") return err(409, "This paper is already being analysed. Wait a few seconds and try again.", { code: "busy", retryable: true });
    return out;
  } catch (e) {
    return storeError(e);
  }
}

export async function auditFromPdf(raw: unknown, ip: string): Promise<AuditResult> {
  const p = raw as { title?: unknown; blocks?: unknown } | null;
  if (!p || typeof p !== "object" || !Array.isArray(p.blocks) || p.blocks.length === 0) {
    return err(400, "No Methods text was sent.");
  }
  if (p.blocks.length > PDF_LIMITS.maxBlocks) return err(413, "The Methods section is too long.");
  let total = 0;
  const blocks: { text: string }[] = [];
  for (const b of p.blocks) {
    const text = (b as { text?: unknown } | null)?.text;
    if (typeof text !== "string") return err(400, "Methods blocks must be text.");
    total += text.length;
    if (total > PDF_LIMITS.maxTotalChars) return err(413, "The Methods section is too long.");
    if (text.trim()) blocks.push({ text });
  }
  if (blocks.length === 0) return err(400, "The Methods text is empty.");
  const title = typeof p.title === "string" ? p.title.slice(0, PDF_LIMITS.maxTitle) : "Uploaded PDF";

  try {
    const q = await takeQuota(ip);
    if (!q.ok) {
      return err(429, q.reason === "ip" ? "You have reached the limit of 10 new analyses per hour." : "The site reached its daily limit of new analyses. Try again tomorrow.", {
        code: "quota",
        retryable: true,
        headers: { "Retry-After": String(q.retryAfterS) },
      });
    }
    const ans = await runEngine({ kind: "blocks", title, blocks });
    if (ans.status !== 200) return engineFailure(ans.status, ans.body);
    const rep = parseEngineReport(ans.body);
    if (!rep) return err(502, "The analysis engine returned a report that did not pass validation, so it was not saved.");
    const id = `pdf_${randomBytes(16).toString("base64url")}`;
    const final: Report = { ...rep, id, doi: null, pmid: null, pmcid: null, url: null, origin: "on_demand_pdf", added_at: new Date().toISOString() };
    await savePrivateReport(final);
    return { status: 200, body: { id, existing: false, private: true } };
  } catch (e) {
    return storeError(e);
  }
}
