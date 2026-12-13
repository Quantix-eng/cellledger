// Papers citing a report, computed on request (scripts/citing_api.py through the engine) for the reports the
// offline run does not cover: reports added from the check bar. Server only. Never called by /api/audit.
//   report found -> cached answer (7 days) -> lock -> daily cap -> engine -> validated -> cached.
import "server-only";
import { backend, StoreUnavailable } from "@/lib/contacts/store";
import { loadDescendants } from "@/lib/extras";
import { countedFindings, findReport, loadReports } from "@/lib/reports";
import { descendantsEntry, type DescendantsEntry, type Report } from "@/lib/schemas";
import { runEngine } from "./engine";
import { getLiveReport } from "./store";

export type CitingResult = { status: number; body: Record<string, unknown> };

const CACHE_KEY = (id: string) => `cellledger:citing:v1:${id}`;
const CACHE_TTL_S = 7 * 24 * 3600;
const LOCK_KEY = (id: string) => `cellledger:lock:citing:${id}`;
const PER_DAY = 200; // computations for the whole site; each one is 1 OpenAlex + up to 25 NCBI requests

const err = (status: number, error: string, code: string, retryable = false): CitingResult => ({
  status,
  body: { error, code, retryable },
});

async function findAny(id: string): Promise<Report | null> {
  const r = loadReports();
  const scanned = r.state === "ok" ? findReport(r.data, id) : undefined;
  return scanned ?? (await getLiveReport(id));
}

async function cached(id: string): Promise<DescendantsEntry | null> {
  try {
    const raw = await backend().cacheGet(CACHE_KEY(id));
    if (!raw) return null;
    const v = JSON.parse(raw) as { until?: number; entry?: unknown };
    if (typeof v.until === "number" && v.until < Date.now()) return null; // the local file store ignores TTLs
    const p = descendantsEntry.safeParse(v.entry);
    return p.success ? p.data : null;
  } catch {
    return null;
  }
}

export async function citingFor(rawId: string): Promise<CitingResult> {
  const id = rawId.slice(0, 80);
  if (!/^[A-Za-z0-9_.-]+$/.test(id)) return err(400, "Invalid report id.", "invalid_input");
  if (id.startsWith("pdf_")) return err(422, "Citing papers are not looked up for a private PDF report.", "not_available");

  const rep = await findAny(id);
  if (!rep) return err(404, "Report not found.", "not_found");

  // The offline run already covers this report: the page reads it from public/descendants.json.
  const d = loadDescendants();
  if (d.state === "ok" && d.data.by_report[id]) return { status: 200, body: { entry: d.data.by_report[id] } };

  const counted = countedFindings(rep);
  if (!counted.length) return err(422, "No listed line was flagged in this paper, so its citing papers are not checked.", "nothing_flagged");
  const oa = rep.openalex;
  if (oa?.status !== "ok" || !oa.openalex_id) return err(422, "This paper has no OpenAlex record, so its citing papers cannot be listed.", "no_openalex");

  const hit = await cached(id);
  if (hit) return { status: 200, body: { entry: hit } };

  let b;
  try {
    b = backend();
  } catch (e) {
    if (e instanceof StoreUnavailable) return err(503, "The database is not available.", "store_unavailable", true);
    throw e;
  }
  if (!(await b.lock(LOCK_KEY(id), 70))) return err(409, "Citing papers are already being read for this report.", "busy", true);
  try {
    const again = await cached(id);
    if (again) return { status: 200, body: { entry: again } };
    const day = await b.incr(`cellledger:citing-day:${new Date().toISOString().slice(0, 10)}`, 26 * 3600);
    if (day > PER_DAY) return err(429, "The daily limit of citing-paper checks is reached. Try again tomorrow.", "quota");

    const ans = await runEngine({
      kind: "citing",
      openalex_id: oa.openalex_id,
      parent_acs: [...new Set(counted.map((f) => f.ac))],
    });
    if (ans.status !== 200) {
      const body = (ans.body ?? {}) as { error?: string; code?: string; retryable?: boolean };
      return err(ans.status >= 400 ? ans.status : 502, body.error ?? "The citing papers could not be read.", body.code ?? "engine_error", body.retryable ?? true);
    }
    const parsed = descendantsEntry.safeParse({
      ...(ans.body as object),
      published_year: rep.date?.slice(0, 4) ?? null,
      flagged_lines: [...new Set(counted.map((f) => f.cell_line))].sort(),
    });
    if (!parsed.success) return err(502, "The engine returned citing papers in an unexpected shape.", "engine_error", true);
    await b
      .cacheSet(CACHE_KEY(id), JSON.stringify({ until: Date.now() + CACHE_TTL_S * 1000, entry: parsed.data }), CACHE_TTL_S)
      .catch(() => {});
    return { status: 200, body: { entry: parsed.data } };
  } finally {
    await b.unlock(LOCK_KEY(id)).catch(() => {});
  }
}
