import type { ReportsState } from "@/lib/reports";

// Explicit message when reports.json is absent or does not match the schema.
export function DataState({ state }: { state: Exclude<ReportsState, { state: "ok" }> }) {
  return (
    <div role="status" className="rounded-md border border-dashed border-rule-strong px-5 py-6 text-sm text-ink-2">
      {state.state === "missing" ? (
        <p>No scan has been published yet. The ledger appears here after the first offline scan.</p>
      ) : (
        <>
          <p>The scan file could not be read, so no result is shown.</p>
          <p className="mt-1 font-mono text-xs text-muted">{state.reason}</p>
        </>
      )}
    </div>
  );
}
