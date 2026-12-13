"use client";

import { Check, Copy, Loader2, Play } from "lucide-react";
import { useEffect, useState } from "react";
import { EDITORS } from "@/lib/copy";

export type ApiExample = { label: string; query: string };

// One-click API demo: pick an example (or type a query string), run it from the browser, read the JSON.
// The curl line is built from the page's own origin, so a copied command works as is.
export function ApiTry({ examples }: { examples: ApiExample[] }) {
  const [query, setQuery] = useState(examples[0]?.query ?? "cell=SMMC-7721");
  const [state, setState] = useState<{ kind: "idle" | "running" | "done" | "error"; status?: number; ms?: number; text?: string }>({ kind: "idle" });
  const [copied, setCopied] = useState(false);
  // Set after mount: the server does not know the origin, and both renders must match.
  const [origin, setOrigin] = useState("");
  useEffect(() => setOrigin(window.location.origin), []);
  const url = `${origin}/api/v1/check?${query}`;
  const curl = `curl -s "${url}"`;

  async function run(q = query) {
    setState({ kind: "running" });
    const t0 = performance.now();
    try {
      const res = await fetch(`/api/v1/check?${q}`, { cache: "no-store" });
      const body = await res.json().catch(() => null);
      setState({
        kind: "done",
        status: res.status,
        ms: Math.round(performance.now() - t0),
        text: body ? JSON.stringify(body, null, 2) : "(no JSON body)",
      });
    } catch {
      setState({ kind: "error", text: "The request did not reach the server." });
    }
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(curl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* the command stays visible and selectable */
    }
  }

  return (
    <div className="card px-5 py-5">
      <div className="flex flex-wrap gap-2">
        {examples.map((e) => (
          <button
            key={e.query}
            type="button"
            onClick={() => { setQuery(e.query); void run(e.query); }}
            className={`btn ${e.query === query ? "border-brand/50 bg-brand-soft" : ""}`}
          >
            {e.label}
          </button>
        ))}
      </div>

      <label className="mt-4 block text-sm text-muted" htmlFor="api-query">Query string</label>
      <div className="mt-1 flex flex-wrap items-stretch gap-2">
        <div className="flex min-w-0 flex-1 items-center rounded-lg border border-rule-strong bg-surface font-mono text-[15px]">
          <span className="shrink-0 pl-3 text-muted">/api/v1/check?</span>
          <input
            id="api-query"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") void run(); }}
            spellCheck={false}
            className="min-w-0 flex-1 bg-transparent py-2 pr-3 focus:outline-none"
          />
        </div>
        <button
          type="button"
          onClick={() => run()}
          disabled={state.kind === "running"}
          className="inline-flex items-center gap-2 rounded-[0.625rem] border border-brand bg-brand px-3.5 py-2 text-sm font-medium text-white hover:bg-brand-strong disabled:opacity-50"
        >
          {state.kind === "running" ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Play aria-hidden className="size-4" />}
          {state.kind === "running" ? EDITORS.running : EDITORS.run}
        </button>
      </div>

      <div className="mt-3 flex items-start gap-2 rounded-lg border border-rule bg-paper px-3 py-2">
        <code className="min-w-0 flex-1 break-all font-mono text-[15px] text-ink-2">{curl}</code>
        <button type="button" onClick={copy} className="btn shrink-0 py-1">
          {copied ? <Check aria-hidden className="size-4 text-sev-none" /> : <Copy aria-hidden className="size-4" />}
          {copied ? EDITORS.copied : EDITORS.copyCurl}
        </button>
      </div>

      <div role="status" aria-live="polite">
        {state.kind === "done" && (
          <p className="mt-4 text-sm text-muted">
            HTTP {state.status} · {state.ms} ms
          </p>
        )}
        {state.kind === "error" && <p className="mt-4 text-sm text-sev-critical">{state.text}</p>}
      </div>
      {state.kind === "done" && (
        <pre className="mt-2 max-h-[28rem] overflow-auto rounded-lg border border-rule bg-paper p-3 font-mono text-[14px] leading-relaxed text-ink-2">
          {state.text}
        </pre>
      )}
    </div>
  );
}
