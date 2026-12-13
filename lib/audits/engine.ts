// Calls the Python detection engine (scripts/engine_api.py, detector v2). Server only.
//  - On Vercel (or when ENGINE_URL is set): HTTPS call to the Python function api/engine.py, with a shared secret.
//  - Locally: runs the same Python code in a child process (no shell, payload on stdin).
// Either way the answer is {status, body}; the caller validates body with zod before storing anything.
import "server-only";
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

export type EngineRequest =
  | { kind: "doi" | "pmid" | "pmcid" | "ppr"; value: string }
  | { kind: "blocks"; title: string; blocks: { text: string }[] }
  | { kind: "citing"; openalex_id: string; parent_acs: string[] };

export type EngineAnswer = { status: number; body: unknown };

const TIMEOUT_MS = 58_000;
const fail = (status: number, error: string): EngineAnswer => ({ status, body: { error, status } });

// VERCEL_URL is the deployment's own *.vercel.app address. Vercel's default Deployment Protection puts a
// login page in front of it (401), so in production the engine is called on the production domain, which
// stays public. Previews keep their own URL and pass the protection with the automation bypass secret
// (VERCEL_AUTOMATION_BYPASS_SECRET, set by Vercel when "Protection Bypass for Automation" is on).
function engineUrl() {
  if (process.env.ENGINE_URL) return process.env.ENGINE_URL;
  const prod = process.env.VERCEL_ENV === "production" ? process.env.VERCEL_PROJECT_PRODUCTION_URL : undefined;
  const host = prod || process.env.VERCEL_URL;
  return host ? `https://${host}/api/engine` : null;
}

async function viaHttp(url: string, req: EngineRequest): Promise<EngineAnswer> {
  const secret = process.env.ENGINE_SECRET;
  if (!secret) return fail(503, "The analysis engine is not configured on this deployment yet.");
  const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-engine-secret": secret,
        ...(bypass ? { "x-vercel-protection-bypass": bypass } : {}),
      },
      body: JSON.stringify(req),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = await res.json().catch(() => null);
    if (!body || typeof body !== "object") return fail(502, "The analysis engine returned an unreadable answer.");
    return { status: res.status, body };
  } catch (e) {
    if (e instanceof DOMException && e.name === "TimeoutError") return fail(504, "The analysis took too long. Try again in a minute.");
    return fail(502, "The analysis engine could not be reached.");
  }
}

function viaChildProcess(req: EngineRequest): Promise<EngineAnswer> {
  const root = process.cwd();
  const venv = path.join(root, ".venv", "bin", "python");
  const python = process.env.PYTHON_BIN || (existsSync(/*turbopackIgnore: true*/ venv) ? venv : "python3");
  return new Promise((resolve) => {
    let out = "";
    let done = false;
    const finish = (a: EngineAnswer) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(a);
    };
    const child = spawn(python, [path.join(root, "scripts", "engine_api.py")], { stdio: ["pipe", "pipe", "ignore"] });
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      finish(fail(504, "The analysis took too long. Try again in a minute."));
    }, TIMEOUT_MS);
    child.on("error", () => finish(fail(503, "Python is not available on this machine (see README: .venv).")));
    child.stdout.on("data", (d) => {
      out += d;
      if (out.length > 5_000_000) child.kill("SIGKILL");
    });
    child.on("close", () => {
      try {
        const parsed = JSON.parse(out) as { status?: unknown; body?: unknown };
        if (typeof parsed.status === "number") return finish({ status: parsed.status, body: parsed.body });
      } catch {
        /* fall through */
      }
      finish(fail(502, "The analysis engine returned an unreadable answer."));
    });
    child.stdin.on("error", () => {});
    child.stdin.end(JSON.stringify(req));
  });
}

export function runEngine(req: EngineRequest): Promise<EngineAnswer> {
  const url = engineUrl();
  if (url) return viaHttp(url, req);
  if (process.env.VERCEL) return Promise.resolve(fail(503, "The analysis engine is not configured on this deployment yet."));
  return viaChildProcess(req);
}
