"use client";

import { ArrowRight, FlaskConical, Loader2 } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { SeverityMark, TIER_SEVERITY } from "@/components/ledger/SeverityMark";
import {
  buildSearchIndex,
  CleanStore,
  exactHits,
  fetchCellIndex,
  findByAc,
  search,
  type CellIndex,
  type CellLine,
  type CleanHit,
  type CleanLine,
  type Hit,
  type SearchIndex,
  type Via,
} from "@/lib/cell-search";
import { CELL_CHECK, CLEAN } from "@/lib/copy";
import type { Severity } from "@/lib/schemas";
import { CleanCard } from "./CleanCard";
import { DiagnosticCard, tierBadge } from "./DiagnosticCard";
import { HeroSearch } from "@/components/site/HeroSearch";
import { NotListedCard } from "./NotListedCard";

type Loaded = { status: "loading" } | { status: "error"; reason: string } | { status: "ready"; data: CellIndex; ix: SearchIndex };
type Store = { status: "loading" } | { status: "error" } | { status: "ready"; store: CleanStore };

/** One suggestion: a flagged line (register, local) or a Cellosaurus line (loaded on demand). */
type Option = {
  ac: string;
  title: string;
  sub: string;
  exact: boolean;
  badge: { severity: Severity; label: string };
  flagged: { line: CellLine; via: Via } | null;
  viaText: string | null;
};

type Result =
  | { kind: "line"; line: CellLine; via: Via | null }
  | { kind: "clean"; line: CleanLine; viaText: string | null }
  | { kind: "several"; query: string; options: Option[] }
  | { kind: "not_listed"; query: string; similar: Hit[]; full: boolean };

/** Keeps the page URL in step with the result, so a check can be shared. No navigation, no reload. */
function writeUrl(params: Record<string, string | null>) {
  const u = new URL(window.location.href);
  u.search = "";
  for (const [k, v] of Object.entries(params)) if (v) u.searchParams.set(k, v);
  window.history.replaceState(window.history.state, "", u);
}

function flaggedOption(h: Hit, cello: string): Option {
  const v = h.via;
  return {
    ac: h.line.ac,
    title: h.line.name,
    sub:
      v.kind === "catalogue"
        ? `${v.bank} ${v.text}${v.discontinued ? ` (${CELL_CHECK.discontinued})` : ""}`
        : v.kind === "alias"
          ? `synonym: ${v.text} · ${h.line.ac}`
          : h.line.ac,
    exact: h.exact,
    badge: { severity: TIER_SEVERITY[h.line.tier], label: tierBadge(h.line.tier, cello) },
    flagged: { line: h.line, via: v },
    viaText: null,
  };
}

function cleanOption(h: CleanHit): Option {
  return {
    ac: h.ac,
    title: h.label,
    sub: h.kind === "s" ? `synonym · ${h.ac}` : h.ac,
    exact: h.exact,
    badge: h.warn ? { severity: "low", label: "Cellosaurus caution" } : { severity: "none", label: CLEAN.badgeShort },
    flagged: null,
    viaText: h.kind === "n" ? null : h.label,
  };
}

/** Exact matches first; within each group the register lines come before the rest of Cellosaurus. */
function merge(flagged: Option[], clean: Option[], limit = 8) {
  const seen = new Set<string>();
  const out: Option[] = [];
  for (const o of [...flagged.filter((o) => o.exact), ...clean.filter((o) => o.exact), ...flagged, ...clean]) {
    if (seen.has(o.ac)) continue;
    seen.add(o.ac);
    out.push(o);
  }
  return out.slice(0, limit);
}

export function CellLineCheck({ heading }: { heading: React.ReactNode }) {
  const inputId = useId();
  const listId = useId();
  const [loaded, setLoaded] = useState<Loaded>({ status: "loading" });
  const [cello, setCello] = useState<Store>({ status: "loading" });
  const [query, setQuery] = useState("");
  const [cleanHits, setCleanHits] = useState<{ q: string; options: Option[] }>({ q: "", options: [] });
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef<{ q: string; ac: string | null } | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const scrollOnResult = useRef(false);
  const ticket = useRef(0);

  const ix = loaded.status === "ready" ? loaded.ix : null;
  const store = cello.status === "ready" ? cello.store : null;
  const data = useMemo(
    () => (loaded.status === "ready" ? { ...loaded.data, banks: store?.meta.banks ?? null } : null),
    [loaded, store],
  );

  const flaggedOptions = useMemo(
    () => (ix && data && query.trim() ? search(ix, query, 8).map((h) => flaggedOption(h, data.cellosaurus_version)) : []),
    [ix, data, query],
  );
  const options = useMemo(
    () => merge(flaggedOptions, cleanHits.q === query ? cleanHits.options : []),
    [flaggedOptions, cleanHits, query],
  );

  // Cellosaurus suggestions: fetched per prefix shard, after a short pause in typing.
  useEffect(() => {
    if (!store || !query.trim()) return;
    let live = true;
    const t = setTimeout(() => {
      store.search(query, 8).then((hits) => live && setCleanHits({ q: query, options: hits.map(cleanOption) }));
    }, 90);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [store, query]);

  const show = useCallback((r: Result, scroll = true) => {
    setResult(r);
    setOpen(false);
    setActive(-1);
    scrollOnResult.current = scroll;
    if (r.kind === "line") writeUrl({ line: r.line.ac, q: r.via && r.via.kind !== "name" ? r.via.text : null });
    else if (r.kind === "clean") writeUrl({ line: r.line.ac, q: r.viaText });
    else writeUrl({ q: r.query });
  }, []);

  /** Opens any accession: the register card if flagged, else the Cellosaurus card. */
  const openAc = useCallback(
    async (ac: string, o: { via?: Via | null; viaText?: string | null; scroll?: boolean } = {}) => {
      const line = ix && findByAc(ix, ac);
      if (line) {
        setQuery(o.viaText ?? line.name);
        return show({ kind: "line", line, via: o.via ?? null }, o.scroll ?? true);
      }
      if (!store) return;
      const t = ++ticket.current;
      setBusy(true);
      const clean = await store.line(ac);
      setBusy(false);
      if (t !== ticket.current || !clean) return;
      setQuery(o.viaText ?? clean.name);
      show({ kind: "clean", line: clean, viaText: o.viaText ?? null }, o.scroll ?? true);
    },
    [ix, store, show],
  );

  /** Exact name, synonym, accession or catalogue number -> its card; several -> a choice; none -> not found. */
  const resolve = useCallback(
    async (q: string, scroll = true) => {
      const text = q.trim();
      if (!text || !ix || !data) return;
      const t = ++ticket.current;
      const flagged = exactHits(ix, text).map((h) => flaggedOption(h, data.cellosaurus_version));
      setBusy(true);
      const clean = store ? (await store.search(text, 30)).filter((h) => h.exact).map(cleanOption) : [];
      setBusy(false);
      if (t !== ticket.current) return;
      const all = merge(flagged, clean, 30);
      if (all.length === 1) {
        const o = all[0];
        return o.flagged
          ? show({ kind: "line", line: o.flagged.line, via: o.flagged.via }, scroll)
          : openAc(o.ac, { viaText: o.viaText, scroll });
      }
      if (all.length > 1) return show({ kind: "several", query: text, options: all }, scroll);
      show({ kind: "not_listed", query: text, similar: search(ix, text, 5), full: !!store }, scroll);
    },
    [ix, data, store, show, openAc],
  );

  const choose = useCallback(
    (o: Option) => {
      if (o.flagged) {
        setQuery(o.flagged.line.name);
        return show({ kind: "line", line: o.flagged.line, via: o.flagged.via });
      }
      void openAc(o.ac, { viaText: o.viaText });
    },
    [show, openAc],
  );

  // Load the register (small, local search) and the Cellosaurus shard map in parallel.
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
      if (live)
        setLoaded(
          r.ok ? { status: "ready", data: r.data, ix: buildSearchIndex(r.data.lines) } : { status: "error", reason: r.reason },
        );
    });
    CleanStore.load().then((r) => {
      if (live) setCello(r.ok ? { status: "ready", store: r.store } : { status: "error" });
    });
    return () => {
      live = false;
    };
  }, []);

  // A check that arrived before the data (shared URL or an early click) runs once both are loaded.
  useEffect(() => {
    if (!ix || cello.status === "loading" || !pending.current) return;
    const { q, ac } = pending.current;
    pending.current = null;
    if (ac) {
      const via = q ? (exactHits(ix, q).find((h) => h.line.ac === ac.toUpperCase())?.via ?? null) : null;
      void openAc(ac, { via, viaText: q || null });
    } else if (q) void resolve(q);
  }, [ix, cello.status, resolve, openAc]);

  useEffect(() => {
    if (result && scrollOnResult.current) resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [result]);

  function submit(e?: React.FormEvent) {
    e?.preventDefault();
    if (open && active >= 0 && options[active]) return choose(options[active]);
    if (!ix || cello.status === "loading") {
      pending.current = { q: query, ac: null };
      return;
    }
    void resolve(query);
  }

  function quick(q: string) {
    setQuery(q);
    if (ix && cello.status !== "loading") void resolve(q);
    else pending.current = { q, ac: null };
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, options.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, -1));
    } else if (e.key === "Escape") {
      setOpen(false);
      setActive(-1);
    }
  }

  const showList = open && query.trim().length > 0 && !!data;
  const waiting = loaded.status === "loading" || busy;

  return (
    <>
      <HeroSearch
        heading={heading}
        bar={
          // pb-3 matches the message line under the home page bar (CheckForm, mt-3), so both bars sit
          // at the same height and the page does not jump when switching tabs.
          <form onSubmit={submit} role="search" className="relative pb-3 text-left">
            <div className="flex items-center gap-2 rounded-2xl border border-rule-strong bg-surface p-2 shadow-bar transition-colors focus-within:border-brand/60">
              <span aria-hidden className="ml-1 grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
                <FlaskConical className="size-[18px]" />
              </span>
              <label htmlFor={inputId} className="sr-only">
                {CELL_CHECK.label}
              </label>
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
                className="min-w-0 flex-1 bg-transparent px-1 py-2 text-[17px] placeholder:text-muted focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Check this cell line"
                className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-brand to-brand-2 text-white shadow-[0_2px_8px_rgb(67_97_238/0.35)] transition-opacity hover:opacity-90"
              >
                {waiting ? <Loader2 className="size-[18px] animate-spin" /> : <ArrowRight className="size-[18px]" />}
              </button>
            </div>

            {showList && (
              <ul
                id={listId}
                role="listbox"
                aria-label="Matching cell lines"
                className="absolute inset-x-0 top-[calc(100%-0.75rem)] z-30 mt-2 max-h-[22rem] overflow-y-auto rounded-xl border border-rule bg-surface p-1.5 text-left shadow-card"
              >
                {options.length === 0 ? (
                  <li className="px-3 py-2.5 text-sm text-muted">{CELL_CHECK.noSuggestion}</li>
                ) : (
                  options.map((o, i) => (
                    <li
                      key={o.ac}
                      id={`${listId}-${i}`}
                      role="option"
                      aria-selected={i === active}
                      // mousedown, not click: fires before the input blur closes the list.
                      onMouseDown={(e) => {
                        e.preventDefault();
                        choose(o);
                      }}
                      onMouseEnter={() => setActive(i)}
                      className={`flex cursor-pointer items-center gap-3 rounded-lg px-3 py-2 ${i === active ? "bg-brand-soft" : ""}`}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[17px] font-medium text-ink">{o.title}</span>
                        <span className="block truncate text-xs text-muted">{o.sub}</span>
                      </span>
                      <SeverityMark severity={o.badge.severity} label={o.badge.label} />
                    </li>
                  ))
                )}
              </ul>
            )}
          </form>
        }
        below={
          <div className="mx-auto w-full max-w-2xl">
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2 text-base text-muted">
              <span>{CELL_CHECK.examples}</span>
              {CELL_CHECK.quick.map((b) => (
                <button
                  key={b.q}
                  type="button"
                  onClick={() => quick(b.q)}
                  className="rounded-md border border-rule-strong bg-surface px-3 py-1 text-sm text-ink-2 transition-colors hover:border-brand/50 hover:text-brand-strong"
                >
                  <span className="font-medium text-ink">{b.label}</span> <span className="text-muted">({b.hint})</span>
                </button>
              ))}
            </div>

            <p aria-live="polite" className="mx-auto mt-3 max-w-xl text-center text-sm text-muted">
              {loaded.status === "loading" && CELL_CHECK.loading}
              {data &&
                (store
                  ? CELL_CHECK.scopeAll(
                      store.meta.counts.terms_in_obo,
                      data.lines.length,
                      data.iclac_version,
                      data.cellosaurus_version,
                    )
                  : CELL_CHECK.scope(data.lines.length, data.iclac_version, data.cellosaurus_version))}
            </p>
            {cello.status === "error" && data && (
              <p className="mt-1 text-center text-sm text-sev-medium">{CELL_CHECK.cleanUnavailable}</p>
            )}
            {loaded.status === "error" && (
              <div role="status" className="card mt-4 px-5 py-4 text-sm text-ink-2">
                <p>The register could not be loaded, so no result is shown.</p>
                <p className="mt-1 font-mono text-xs text-muted">{loaded.reason}</p>
              </div>
            )}
          </div>
        }
      />

      <div ref={resultRef} aria-live="polite" className="mx-auto w-full max-w-6xl scroll-mt-24 px-5 pb-20 empty:hidden">
        {data && result?.kind === "line" && (
          <DiagnosticCard line={result.line} via={result.via} data={data} onPick={(ac) => void openAc(ac)} />
        )}
        {data && result?.kind === "clean" && (
          <CleanCard line={result.line} viaText={result.viaText} data={data} onPick={(ac) => void openAc(ac)} />
        )}
        {data && result?.kind === "not_listed" && (
          <NotListedCard
            query={result.query}
            similar={result.similar}
            data={data}
            full={result.full}
            total={store?.meta.counts.terms_in_obo ?? 0}
            onPick={(ac) => void openAc(ac)}
          />
        )}
        {data && result?.kind === "several" && (
          <section className="card p-6">
            <p className="text-[17px] text-ink">{CELL_CHECK.several(result.query)}</p>
            <ul className="mt-4 grid gap-2 sm:grid-cols-2">
              {result.options.map((o) => (
                <li key={o.ac}>
                  <button
                    type="button"
                    onClick={() => choose(o)}
                    className="flex w-full items-center gap-3 rounded-lg border border-rule px-3.5 py-2.5 text-left transition-colors hover:border-brand/50 hover:bg-brand-soft"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium text-ink">{o.title}</span>
                      <span className="block font-mono text-xs text-muted">{o.ac}</span>
                    </span>
                    <SeverityMark severity={o.badge.severity} label={o.badge.label} />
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
