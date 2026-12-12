import Link from "next/link";
import { CheckForm, type IndexEntry } from "@/components/check/CheckForm";
import { LedgerRow } from "@/components/ledger/LedgerRow";
import { DataState } from "@/components/ui/DataState";
import { demoCases } from "@/lib/demos";
import { formatStamp, plural } from "@/lib/format";
import { flagged, latestFlagged, loadReports } from "@/lib/reports";

export default function Home() {
  const r = loadReports();
  const data = r.state === "ok" ? r.data : null;

  const index: IndexEntry[] =
    data?.reports.map((x) => ({
      id: x.id,
      doi: x.doi?.toLowerCase() ?? null,
      pmid: x.pmid ?? null,
      ppr: x.europepmc_id?.toUpperCase() ?? null,
    })) ?? [];
  const demos = data ? demoCases(data) : [];
  const latest = data ? latestFlagged(data, 3) : [];
  const counts = data?.meta.database.counts;

  return (
    <>
      {/* 1. The main use: check one preprint */}
      <section id="check" className="mx-auto max-w-6xl scroll-mt-8 px-5 pt-16 pb-14 sm:pt-24">
        <div className="max-w-3xl">
          <h1 className="font-serif text-4xl leading-[1.1] tracking-tight sm:text-5xl">
            Does this preprint use a misidentified cell line?
          </h1>
          <p className="mt-5 max-w-2xl text-[17px] leading-relaxed text-ink-2">
            Paste a bioRxiv or medRxiv link. CellLedger reads the Methods section and checks each cell line it names
            against the ICLAC register of misidentified cell lines and against Cellosaurus.
          </p>
          <div className="mt-8">
            <CheckForm index={index} scanLabel={data ? formatStamp(data.meta.generated_at) : null} />
          </div>

          {demos.length > 0 && (
            <div id="examples" className="mt-6 flex flex-wrap items-baseline gap-x-2 gap-y-2 text-sm">
              <span className="mr-1 text-muted">Examples from the scan:</span>
              {demos.map((d) => (
                <Link
                  key={d.key}
                  href={`/report/${encodeURIComponent(d.id)}`}
                  title={d.hint}
                  className="rounded-full border border-rule-strong px-3 py-1 text-ink-2 hover:border-ink hover:text-ink"
                >
                  {d.label}
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* 2. The ledger */}
      <section aria-labelledby="latest" className="mx-auto max-w-6xl px-5">
        <div className="flex items-baseline justify-between border-b border-ink pb-3">
          <h2 id="latest" className="font-serif text-2xl">Latest detected and contacted preprints</h2>
          {data && (
            <p className="hidden text-xs text-muted sm:block">
              Last scan {formatStamp(data.meta.generated_at)}
            </p>
          )}
        </div>
        {r.state !== "ok" ? (
          <div className="mt-6"><DataState state={r} /></div>
        ) : latest.length === 0 ? (
          <p className="py-6 text-sm text-ink-2">The last scan flagged no preprint.</p>
        ) : (
          <>
            <ul>{latest.map((x) => <LedgerRow key={x.id} report={x} />)}</ul>
            <div className="mt-6">
              <Link href="/dashboard" className="inline-block rounded-md border border-rule-strong px-4 py-2 text-sm hover:border-ink">
                View full dashboard ({plural(flagged(r.data).length, "preprint")})
              </Link>
            </div>
          </>
        )}
      </section>

      {/* 3. What the last scan covered, read from reports.json */}
      {data && counts && (
        <section aria-labelledby="scope" className="mx-auto mt-20 max-w-6xl px-5">
          <h2 id="scope" className="eyebrow">Scope of the last scan</h2>
          <dl className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-md border border-rule bg-rule sm:grid-cols-4">
            {[
              [data.meta.scan.papers_cached, "preprints fetched", "bioRxiv and medRxiv, open access, Europe PMC"],
              [data.meta.scan.methods_status.ok ?? 0, "Methods sections read", "the only section scanned"],
              [flagged(data).length, "preprints flagged", "at least one listed line, before human review"],
              [counts.entries, "cell lines in the reference list", "ICLAC v14 Tables 1–2 and Cellosaurus flags"],
            ].map(([n, label, note]) => (
              <div key={label as string} className="bg-surface px-4 py-4">
                <dt className="sr-only">{label}</dt>
                <dd>
                  <span className="block font-serif text-3xl">{(n as number).toLocaleString("en-US")}</span>
                  <span className="mt-1 block text-sm text-ink">{label}</span>
                  <span className="mt-0.5 block text-xs text-muted">{note}</span>
                </dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-xs text-muted">
            Updated by an offline scan, not in real time. Detection precision has not been measured yet: see{" "}
            <Link href="/methodology" className="link">method and limits</Link>.
          </p>
        </section>
      )}

      {/* 4. The three uses, one per audience */}
      <section aria-labelledby="uses" className="mx-auto mt-20 max-w-6xl px-5">
        <h2 id="uses" className="eyebrow">Use it to</h2>
        <ul className="mt-4 grid gap-px overflow-hidden rounded-md border border-rule bg-rule sm:grid-cols-3">
          {[
            ["Review a paper", "For reviewers and editors. Paste a preprint link above to see the exact Methods sentence and the register entry.", "/#check", "Check a preprint"],
            ["Check a line before ordering", "For lab staff. Search a cell line name or catalogue number before an experiment.", "/cell-check", "Cell line check"],
            ["Follow the literature", "For everyone. Every flagged preprint from the scan, with its evidence.", "/dashboard", "Open the ledger"],
          ].map(([title, body, href, cta]) => (
            <li key={title} className="flex flex-col bg-surface px-5 py-5">
              <h3 className="font-medium">{title}</h3>
              <p className="mt-1.5 flex-1 text-sm leading-relaxed text-ink-2">{body}</p>
              <Link href={href} className="link mt-4 text-sm">{cta}</Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
