"use client";

import { ArrowRight, FlaskConical, Loader2 } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { SeverityMark, TIER_SEVERITY } from "@/components/ledger/SeverityMark";
import {
  buildSearchIndex,
  exactHits,
  fetchCellIndex,
  findByAc,
  search,
  type CellIndex,
  type CellLine,
  type Hit,
  type SearchIndex,
  type Via,
} from "@/lib/cell-search";
import { CELL_CHECK } from "@/lib/copy";
import { DiagnosticCard, tierBadge } from "./DiagnosticCard";
import { NotListedCard } from "./NotListedCard";

type Loaded = { status: "loading" } | { status: "error"; reason: string } | { status: "ready"; data: CellIndex; ix: SearchIndex };

type Result =
  | { kind: "line"; line: CellLine; via: Via | null }
  | { kind: "several"; query: string; hits: Hit[] }
  | { kind: "not_listed"; query: string; similar: Hit[] };

/** Keeps the page URL in step with the result, so a check can be shared. No navigation, no reload. */
function writeUrl(params: Record<string, string | null>) {
  const u = new URL(window.location.href);
  u.search = "";
  for (const [k, v] of Object.entries(params)) if (v) u.searchParams.set(k, v);
  window.history.replaceState(window.history.state, "", u);
}

export function CellLineCheck() {
  const inputId = useId();
  const listId = useId();
  const [loaded, setLoaded] = useState<Loaded>({ status: "loading" });
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [result, setResult] = useState<Result | null>(null);
  const pending = useRef<{ q: string; ac: string | null } | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const scrollOnResult = useRef(false);

  const ix = loaded.status === "ready" ? loaded.ix : null;
  const hits = useMemo(() => (ix && query.trim() ? search(ix, query, 8) : []), [ix, query]);

  const show = useCallback((r: Result, scroll = true) => {
    setResult(r);
    setOpen(false);
    setActive(-1);
    scrollOnResult.current = scroll;
    if (r.kind === "line") writeUrl({ line: r.line.ac, q: r.via && r.via.kind !== "name" ? r.via.text : null });
    else writeUrl({ q: r.query });
  }, []);

  /** Exact name, synonym, accession or catalogue number -> its card; several -> a choice; none -> not listed. */
  const resolve = useCallback(
    (q: string, index: SearchIndex, scroll = true) => {
      const text = q.trim();
      if (!text) return;
      const exact = exactHits(index, text);
      if (exact.length === 1) return show({ kind: "line", line: exact[0].line, via: exact[0].via }, scroll);
      if (exact.length > 1) return show({ kind: "several", query: text, hits: exact }, scroll);
      show({ kind: "not_listed", query: text, similar: search(index, text, 5) }, scroll);
    },
    [show],
  );

  const pickAc = useCallback(
    (ac: string, via: Via | null = null) => {
      const line = ix && findByAc(ix, ac);
      if (!line) return;
      setQuery(line.name);
      show({ kind: "line", line, via });
    },
    [ix, show],
  );

  // Load the static index once; resolve a check that arrived before it (URL or quick button).
  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const q = p.get("q");
    const ac = p.get("line");
    if (q || ac) {
      pending.current = { q: q ?? "", ac };
      setQuery(q ?? "");
    }
    let live = true;
    fetchCellIndex().then((r) => {
      if (!live) return;
      setLoaded(r.ok ? { status: "ready", data: r.data, ix: buildSearchIndex(r.data.lines) } : { status: "error", reason: r.reason });
    });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (!ix || !pending.current) return;
    const { q, ac } = pending.current;
    pending.current = null;
    const line = ac ? findByAc(ix, ac) : null;
    if (line) {
      const via = q ? exactHits(ix, q).find((h) => h.line.ac === line.ac)?.via ?? null : null;
      setQuery(q || line.name);
      show({ kind: "line", line, via }, false);
    } else if (q) resolve(q, ix, false);
  }, [ix, resolve, show]);

  useEffect(() => {
    if (result && scrollOnResult.current) resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [result]);

  function submit(e?: React.FormEvent) {
    e?.preventDefault();
    if (open && active >= 0 && hits[active]) return pickAc(hits[active].line.ac, hits[active].via);
    if (!ix) {
      pending.current = { q: query, ac: null };
      return;
    }
    resolve(query, ix);
  }

  function quick(q: string) {
    setQuery(q);
    if (ix) resolve(q, ix);
    else pending.current = { q, ac: null };
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, hits.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, -1));
    } else if (e.key === "Escape") {
      setOpen(false);
      setActive(-1);
    }
  }

  const showList = open && query.trim().length > 0 && loaded.status === "ready";
  const data = loaded.status === "ready" ? loaded.data : null;

  return (
    <>
      <div className="mx-auto w-full max-w-2xl">
        <form onSubmit={submit} role="search" className="relative">
          <div className="flex items-center gap-2 rounded-2xl border border-rule-strong bg-surface p-2 shadow-bar transition-colors focus-within:border-brand/60">
            <span aria-hidden className="ml-1 grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
              <FlaskConical className="size-[18px]" />
            </span>
            <label htmlFor={inputId} className="sr-only">{CELL_CHECK.label}</label>
            <input
              id={inputId}
              role="combobox"
              aria-expanded={showList}
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={showList && active >= 0 ? `${listId}-${active}` : undefined}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setOpen(true);
                setActive(-1);
              }}
              onFocus={() => setOpen(true)}
              onBlur={() => setOpen(false)}
              onKeyDown={onKeyDown}
              placeholder={CELL_CHECK.placeholder}
              autoComplete="off"
              spellCheck={false}
              className="min-w-0 flex-1 bg-transparent px-1 py-2 text-[15px] placeholder:text-muted focus:outline-none"
            />
            <button
              type="submit"
              aria-label="Check this cell line"
              className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-brand to-brand-2 text-white shadow-[0_2px_8px_rgb(67_97_238/0.35)] transition-opacity hover:opacity-90"
            >
              {loaded.status === "loading" ? (
                <Loader2 className="size-[18px] animate-spin" />
              ) : (
                <ArrowRight className="size-[18px]" />
              )}
            </button>
          </div>

          {showList && (
            <ul
              id={listId}
              role="listbox"
              aria-label="Matching cell lines"
              className="absolute inset-x-0 top-full z-30 mt-2 max-h-[22rem] overflow-y-auto rounded-xl border border-rule bg-surface p-1.5 text-left shadow-card"
            >
              {hits.length === 0 ? (
                <li className="px-3 py-2.5 text-sm text-muted">{CELL_CHECK.noSuggestion}</li>
              ) : (
                hits.map((h, i) => (
                  <li
                    key={h.line.ac}
                    id={`${listId}-${i}`}
                    role="option"
                    aria-selected={i === active}
                    // mousedown, not click: fires before the input blur closes the list.
                    onMouseDown={(e) => {
                      e.preventDefault();
                      pickAc(h.line.ac, h.via);
                    }}
                    onMouseEnter={() => setActive(i)}
                    className={`flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 ${i === active ? "bg-brand-soft" : ""}`}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-medium text-ink">{h.line.name}</span>
                      <span className="block truncate text-xs text-muted">
                        {h.via.kind === "catalogue"
                          ? `${h.via.bank} ${h.via.text}${h.via.discontinued ? ` (${CELL_CHECK.discontinued})` : ""}`
                          : h.via.kind === "alias"
                            ? `synonym: ${h.via.text}`
                            : h.line.ac}
                      </span>
                    </span>
                    <SeverityMark severity={TIER_SEVERITY[h.line.tier]} label={tierBadge(h.line.tier, data!.cellosaurus_version)} />
                  </li>
                ))
              )}
            </ul>
          )}
        </form>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-[13px] text-muted">
          <span>{CELL_CHECK.examples}</span>
          {CELL_CHECK.quick.map((b) => (
            <button
              key={b.q}
              type="button"
              onClick={() => quick(b.q)}
              className="rounded-md border border-rule-strong bg-surface px-2.5 py-1 text-xs text-ink-2 transition-colors hover:border-brand/50 hover:text-brand-strong"
            >
              <span className="font-medium text-ink">{b.label}</span> <span className="text-muted">({b.hint})</span>
            </button>
          ))}
        </div>

        <p aria-live="polite" className="mt-3 text-center text-xs text-muted">
          {loaded.status === "loading" && CELL_CHECK.loading}
          {data && CELL_CHECK.scope(data.lines.length, data.iclac_version, data.cellosaurus_version)}
        </p>
        {loaded.status === "error" && (
          <div role="status" className="card mt-4 px-5 py-4 text-sm text-ink-2">
            <p>The register could not be loaded, so no result is shown.</p>
            <p className="mt-1 font-mono text-xs text-muted">{loaded.reason}</p>
          </div>
        )}
      </div>

      <div ref={resultRef} aria-live="polite" className="mx-auto mt-12 w-full max-w-6xl scroll-mt-24">
        {data && result?.kind === "line" && <DiagnosticCard line={result.line} via={result.via} data={data} onPick={(ac) => pickAc(ac)} />}
        {data && result?.kind === "not_listed" && (
          <NotListedCard query={result.query} similar={result.similar} data={data} onPick={(ac) => pickAc(ac)} />
        )}
        {data && result?.kind === "several" && (
          <section className="card p-6">
            <p className="text-[15px] text-ink">{CELL_CHECK.several(result.query)}</p>
            <ul className="mt-4 grid gap-2 sm:grid-cols-2">
              {result.hits.map((h) => (
                <li key={h.line.ac}>
                  <button
                    type="button"
                    onClick={() => pickAc(h.line.ac, h.via)}
                    className="flex w-full items-center gap-3 rounded-lg border border-rule px-3.5 py-2.5 text-left transition-colors hover:border-brand/50 hover:bg-brand-soft"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-ink">{h.line.name}</span>
                      <span className="block font-mono text-xs text-muted">{h.line.ac}</span>
                    </span>
                    <SeverityMark severity={TIER_SEVERITY[h.line.tier]} label={tierBadge(h.line.tier, data.cellosaurus_version)} />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </>
  );
}
