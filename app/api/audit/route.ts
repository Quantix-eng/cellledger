// POST /api/audit  { input: "<link, DOI, PMID, PMCID>" }  or  { pdf: { title, blocks: [{ text }] } }
// Runs the detection engine on one paper and adds the report to the database. Public, so it is guarded:
// same-site requests only, size cap, hourly quota per visitor, one analysis per paper at a time.
// Most papers take 1-2 s (NCBI PMC); a preprint read from Europe PMC takes 15-40 s (measured), hence maxDuration 60.
import { NextResponse, type NextRequest } from "next/server";
import { auditFromInput, auditFromPdf, type AuditResult } from "@/lib/audits/service";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 1_000_000;

function send(r: AuditResult) {
  return NextResponse.json(r.body, { status: r.status, headers: { "Cache-Control": "no-store", ...r.headers } });
}
const fail = (status: number, error: string) =>
  send({ status, body: { error, code: status >= 500 ? "server_error" : "invalid_input", retryable: status >= 500 } });

function clientIp(req: NextRequest) {
  // Vercel overwrites x-forwarded-for with the real client address.
  return req.headers.get("x-forwarded-for")?.split(",")[0].trim() || req.headers.get("x-real-ip") || "unknown";
}

export async function POST(req: NextRequest) {
  // Cross-site requests (a form on another site posting here) are refused.
  const origin = req.headers.get("origin");
  if (origin) {
    let host: string | null = null;
    try {
      host = new URL(origin).host;
    } catch {
      /* invalid origin */
    }
    if (host !== req.headers.get("host")) return fail(403, "Cross-site requests are not allowed.");
  }
  if (!(req.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) {
    return fail(415, "Send the request as JSON.");
  }
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY_BYTES) return fail(413, "The request is too large.");

  let text: string;
  try {
    text = await req.text();
  } catch {
    return fail(400, "The request could not be read.");
  }
  if (text.length > MAX_BODY_BYTES) return fail(413, "The request is too large.");
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return fail(400, "The request is not valid JSON.");
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) return fail(400, "The request must be a JSON object.");

  const b = body as { input?: unknown; pdf?: unknown };
  const ip = clientIp(req);
  try {
    if (b.pdf !== undefined) return send(await auditFromPdf(b.pdf, ip));
    return send(await auditFromInput(b.input, ip));
  } catch (e) {
    console.error("[api/audit]", e instanceof Error ? e.message : e);
    return fail(500, "The analysis failed unexpectedly. Try again later.");
  }
}
