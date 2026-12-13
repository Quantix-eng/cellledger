"use client";

// For a report the offline run does not cover (added from the check bar): asks /api/citing/[id] once the page
// has loaded. The answer is cached on the server for 7 days, so a second visit is instant.
import { LoaderCircle, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { CITING } from "@/lib/copy";
import { descendantsEntry, type DescendantsEntry } from "@/lib/schemas";
import { CitingEntryView } from "./CitingEntryView";

type State =
  | { kind: "loading" }
  | { kind: "ok"; entry: DescendantsEntry }
  | { kind: "error"; message: string; retryable: boolean };

export function CitingLoader({ id, year, citedBy }: { id: string; year: string | null | undefined; citedBy?: number | null }) {
  const [state, setState] = useState<State>({ kind: "loading" });

  const load = useCallback(async () => {
    setState({ kind: "loading" });
    try {
      const res = await fetch(`/api/citing/${encodeURIComponent(id)}`, { method: "POST", cache: "no-store" });
      const body = (await res.json().catch(() => null)) as { entry?: unknown; error?: string; retryable?: boolean } | null;
      if (res.ok && body?.entry) {
        const p = descendantsEntry.safeParse(body.entry);
        if (p.success) return setState({ kind: "ok", entry: p.data });
      }
      setState({ kind: "error", message: body?.error ?? "The citing papers could not be read.", retryable: body?.retryable ?? true });
    } catch {
      setState({ kind: "error", message: "The citing papers could not be read.", retryable: true });
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  if (state.kind === "ok") return <CitingEntryView entry={state.entry} year={year} citedBy={citedBy} />;
  if (state.kind === "loading") {
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-ink-2">
        <LoaderCircle aria-hidden className="size-4 animate-spin text-brand" />
        {CITING.loading}
      </p>
    );
  }
  return (
    <div className="text-sm text-muted">
      <p>{state.message}</p>
      {state.retryable && (
        <button type="button" onClick={() => void load()} className="mt-2 inline-flex items-center gap-1.5 text-brand-strong hover:underline">
          <RotateCcw aria-hidden className="size-3.5" />
          {CITING.retry}
        </button>
      )}
    </div>
  );
}
