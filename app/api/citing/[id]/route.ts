// POST /api/citing/[id]  ->  {entry} | {error, code, retryable}
// Papers citing a report and whether their Methods name the same listed line (lib/audits/citing.ts).
// Called by the report page after it has loaded, only for reports the offline run does not cover.
// Separate from /api/audit on purpose: it can never slow down or break an audit.
import { NextResponse, type NextRequest } from "next/server";
import { citingFor } from "@/lib/audits/citing";
import { StoreUnavailable } from "@/lib/audits/store";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

const send = (status: number, body: Record<string, unknown>) =>
  NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const origin = req.headers.get("origin");
  if (origin) {
    let host: string | null = null;
    try {
      host = new URL(origin).host;
    } catch {
      /* invalid origin */
    }
    if (host !== req.headers.get("host")) return send(403, { error: "Cross-site requests are not allowed.", code: "invalid_input", retryable: false });
  }
  const { id } = await params;
  try {
    const r = await citingFor(decodeURIComponent(id));
    return send(r.status, r.body);
  } catch (e) {
    if (e instanceof StoreUnavailable) return send(503, { error: "The database is not available.", code: "store_unavailable", retryable: true });
    console.error("[citing] unexpected", e);
    return send(500, { error: "The citing papers could not be read.", code: "server_error", retryable: true });
  }
}
