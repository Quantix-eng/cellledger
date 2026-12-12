import type { Metadata } from "next";
import { lineNames } from "@/components/ledger/LedgerRow";
import { LedgerTable, type TableRow } from "@/components/ledger/LedgerTable";
import { DataState } from "@/components/ui/DataState";
import { cleanTitle, formatStamp, plural } from "@/lib/format";
import { flagged, loadReports } from "@/lib/reports";

export const metadata: Metadata = { title: "Ledger" };

// Public and read-only by default (CLAUDE.md section 12, not yet confirmed). No author e-mails here.
export default function Dashboard() {
  const r = loadReports();
  return (
    <div className="mx-auto max-w-6xl px-5 py-12">
      <h1 className="text-3xl font-semibold tracking-tight">Ledger</h1>
      {r.state !== "ok" ? (
        <div className="mt-8"><DataState state={r} /></div>
      ) : (
        <>
          <p className="mt-2 max-w-2xl text-ink-2">
            {plural(flagged(r.data).length, "preprint")} where the scan of {formatStamp(r.data.meta.generated_at)} found a
            listed cell line in the Methods section. Each one is a candidate for human review, not a verdict.
          </p>
          <div className="mt-8">
            <LedgerTable
              rows={flagged(r.data).map(
                (x): TableRow => ({
                  id: x.id,
                  title: cleanTitle(x.title),
                  server: x.server ?? "Preprint",
                  date: x.date ?? null,
                  doi: x.doi?.toLowerCase() ?? null,
                  severity: x.severity,
                  lines: lineNames(x),
                }),
              )}
            />
          </div>
        </>
      )}
    </div>
  );
}
