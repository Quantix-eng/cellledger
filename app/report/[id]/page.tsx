import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FindingCard } from "@/components/evidence/FindingCard";
import { lineNames } from "@/components/ledger/LedgerRow";
import { SeverityMark } from "@/components/ledger/SeverityMark";
import { DataState } from "@/components/ui/DataState";
import { europepmcUrl, METHODS_STATUS, OPENALEX_LABEL, STATUS } from "@/lib/copy";
import { cleanTitle, formatDate, formatStamp, plural } from "@/lib/format";
import { countedFindings, findReport, loadReports } from "@/lib/reports";
import type { Report } from "@/lib/schemas";

export const dynamicParams = false;

export function generateStaticParams() {
  const r = loadReports();
  // Next needs at least one param for a static dynamic route; "_" renders the explicit data state.
  return r.state === "ok" && r.data.reports.length ? r.data.reports.map((x) => ({ id: x.id })) : [{ id: "_" }];
}

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const r = loadReports();
  const rep = r.state === "ok" ? findReport(r.data, decodeURIComponent(id)) : undefined;
  return { title: rep ? `Report: ${lineNames(rep).join(", ") || cleanTitle(rep.title)}` : "Report" };
}

function verdict(rep: Report) {
  const n = countedFindings(rep).length;
  if (rep.severity === "none") return "No listed cell line was found in the Methods section.";
  if (n === 0) return "A listed cell line is named, but only to criticise or exclude it. It is not counted.";
  return `${plural(n, "listed cell line")} named in the Methods section.`;
}

export default async function ReportPage({ params }: Props) {
  const { id } = await params;
  const r = loadReports();
  if (r.state !== "ok") {
    return <div className="mx-auto max-w-3xl px-5 py-16"><DataState state={r} /></div>;
  }
  const rep = findReport(r.data, decodeURIComponent(id));
  if (!rep) notFound();

  const counted = countedFindings(rep);
  const notCounted = rep.findings.filter((f) => f.severity === "info");
  const oa = rep.openalex;

  return (
    <div className="mx-auto max-w-3xl px-5 py-12">
      <Link href="/dashboard" className="text-sm text-muted hover:text-ink">← Ledger</Link>

      <header className="mt-6">
        <p className="text-sm text-muted">
          {rep.server ?? "Preprint"} · {formatDate(rep.date)}
          {rep.doi && (
            <>
              {" · "}
              <a className="link font-mono" href={rep.url ?? `https://doi.org/${rep.doi}`}>{rep.doi}</a>
            </>
          )}
        </p>
        <h1 className="mt-3 font-serif text-3xl leading-tight tracking-tight sm:text-[2.1rem]">
          {cleanTitle(rep.title)}
        </h1>
      </header>

      <section aria-label="Summary" className="mt-8 rounded-md border border-rule bg-surface px-5 py-4">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-2">
          <SeverityMark severity={rep.severity} />
          <p className="text-[15px] text-ink">{verdict(rep)}</p>
          <span className="ml-auto text-sm text-muted">{STATUS.detected}</span>
        </div>
        <dl className="mt-3 grid gap-x-6 gap-y-1 border-t border-rule pt-3 text-sm sm:grid-cols-2">
          <div><dt className="inline text-muted">Scanned: </dt><dd className="inline">{METHODS_STATUS[rep.methods_status] ?? rep.methods_status}</dd></div>
          <div><dt className="inline text-muted">Scan date: </dt><dd className="inline">{formatStamp(r.data.meta.generated_at)}</dd></div>
          {oa && (
            <div className="sm:col-span-2">
              <dt className="inline text-muted">Cited by: </dt>
              <dd className="inline">
                {oa.cited_by_count != null ? (
                  <>
                    {oa.openalex_id ? <a className="link" href={oa.openalex_id}>{oa.cited_by_count}</a> : oa.cited_by_count}{" "}
                    <span className="text-muted">(OpenAlex, {OPENALEX_LABEL})</span>
                  </>
                ) : (
                  <span className="text-muted">not available</span>
                )}
              </dd>
            </div>
          )}
          {rep.europepmc_id && (
            <div className="sm:col-span-2">
              <dt className="inline text-muted">Full text: </dt>
              <dd className="inline"><a className="link" href={europepmcUrl(rep.europepmc_id)}>Europe PMC {rep.europepmc_id}</a></dd>
            </div>
          )}
        </dl>
      </section>

      {counted.length > 0 && (
        <section aria-label="Flagged cell lines" className="mt-10 space-y-6">
          {counted.map((f) => <FindingCard key={f.ac} f={f} />)}
        </section>
      )}

      {notCounted.length > 0 && (
        <section aria-labelledby="not-counted" className="mt-10">
          <h2 id="not-counted" className="eyebrow">Named but not counted</h2>
          <div className="mt-3 space-y-6">
            {notCounted.map((f) => <FindingCard key={f.ac} f={f} />)}
          </div>
        </section>
      )}

      <p className="mt-10 border-t border-rule pt-4 text-sm text-muted">
        A match means the name appears in the Methods section. It does not prove the cells used were the misidentified
        stock. Read the paper before drawing a conclusion. <Link className="link" href="/methodology">Method and limits</Link>.
      </p>
    </div>
  );
}
