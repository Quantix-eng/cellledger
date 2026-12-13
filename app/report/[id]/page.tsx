import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CitingPapers } from "@/components/evidence/CitingPapers";
import { FindingCard } from "@/components/evidence/FindingCard";
import { NextSteps } from "@/components/evidence/NextSteps";
import { PaperFacts } from "@/components/evidence/PaperFacts";
import { Verdict } from "@/components/evidence/Verdict";
import { lineNames } from "@/components/ledger/LedgerRow";
import { DataState } from "@/components/ui/DataState";
import { docTypeLabel, ON_DEMAND, pdfServer, REPORT } from "@/lib/copy";
import { cleanTitle, formatDate } from "@/lib/format";
import { getLiveReport } from "@/lib/audits/store";
import { loadDescendants } from "@/lib/extras";
import { countedFindings, findReport, loadReports } from "@/lib/reports";

// Rendered per request: the id can belong to the offline scan (public/reports.json) or to a report a
// visitor added (Redis). Private PDF reports must never sit in a shared cache.
export const dynamic = "force-dynamic";

async function findAnyReport(id: string) {
  const r = loadReports();
  const scanned = r.state === "ok" ? findReport(r.data, id) : undefined;
  return { r, rep: scanned ?? (await getLiveReport(id)) ?? undefined };
}

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const { rep } = await findAnyReport(decodeURIComponent(id));
  return {
    title: rep ? `Report: ${lineNames(rep).join(", ") || cleanTitle(rep.title)}` : "Report",
    // A private PDF report is for whoever holds the link: keep it out of search engines.
    robots: rep?.origin === "on_demand_pdf" ? { index: false, follow: false } : undefined,
  };
}

// Reading order, most to least important:
//   1. what this page is and which paper      (header)
//   2. the answer in one glance               (verdict)
//   3. what to do, by reader                  (next steps)
//   4. the evidence, one card per cell line   (findings) + paper and scan facts (sidebar)
export default async function ReportPage({ params }: Props) {
  const { id } = await params;
  const { r, rep } = await findAnyReport(decodeURIComponent(id));
  if (r.state !== "ok") {
    return <div className="mx-auto max-w-3xl px-5 py-16"><DataState state={r} /></div>;
  }
  if (!rep) notFound();

  const counted = countedFindings(rep);
  const notCounted = rep.findings.filter((f) => f.severity === "info");
  const desc = loadDescendants();

  return (
    <div className="mx-auto max-w-6xl px-5 py-8 sm:py-10">
      <Link href="/dashboard" className="inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
        <ArrowLeft aria-hidden className="size-4" /> {REPORT.back}
      </Link>

      <header className="mt-6 max-w-4xl">
        <p className="eyebrow text-brand-strong">{REPORT.eyebrow}</p>
        <h1 className="mt-2 text-2xl font-semibold leading-tight tracking-tight sm:text-[1.75rem]">{cleanTitle(rep.title)}</h1>
        <p className="mt-2 text-sm text-muted">
          {docTypeLabel(rep)} · {formatDate(rep.date)}
        </p>
        <p className="mt-3 text-[15px] text-ink-2">{REPORT.intro}</p>
        {rep.origin && (
          <p role="note" className="card mt-4 border-l-4 border-l-brand px-4 py-3 text-sm text-ink-2">
            <span className="font-medium text-ink">{rep.origin === "on_demand_pdf" ? ON_DEMAND.pdfBadge : ON_DEMAND.badge}.</span>{" "}
            {rep.origin === "on_demand_pdf" ? ON_DEMAND.pdfNotice : ON_DEMAND.publicNotice}
          </p>
        )}
        {rep.origin === "on_demand" && pdfServer(rep) && (
          <p role="note" className="card mt-3 border-l-4 border-l-sev-medium px-4 py-3 text-sm text-ink-2">
            <span className="font-medium text-ink">{ON_DEMAND.pdfSourceBadge(pdfServer(rep)!)}.</span>{" "}
            {ON_DEMAND.pdfSourceNotice(pdfServer(rep)!)}
          </p>
        )}
        {rep.analysed_version === "published" && rep.preprint_doi && (
          <p role="note" className="card mt-3 border-l-4 border-l-sev-medium px-4 py-3 text-sm text-ink-2">
            <span className="font-medium text-ink">{ON_DEMAND.publishedBadge}.</span>{" "}
            {ON_DEMAND.publishedNotice(rep.preprint_doi)}
          </p>
        )}
      </header>

      <div className="mt-8">
        <Verdict rep={rep} counted={counted} />
      </div>

      {counted.length > 0 && <NextSteps rep={rep} counted={counted} />}

      <div className="mt-12 grid gap-10 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="min-w-0 space-y-12">
          {counted.length > 0 && (
            <section aria-labelledby="findings">
              <h2 id="findings" className="text-lg font-semibold tracking-tight">
                {REPORT.findingsTitle} <span className="tnum font-normal text-muted">({counted.length})</span>
              </h2>
              <div className="mt-4 space-y-6">
                {counted.map((f) => <FindingCard key={f.ac} f={f} />)}
              </div>
            </section>
          )}

          {notCounted.length > 0 && (
            <section aria-labelledby="not-counted">
              <h2 id="not-counted" className="text-lg font-semibold tracking-tight">{REPORT.notCountedTitle}</h2>
              <p className="mt-1 text-sm text-muted">{REPORT.notCountedIntro}</p>
              <div className="mt-4 space-y-4">
                {notCounted.map((f) => <FindingCard key={f.ac} f={f} compact />)}
              </div>
            </section>
          )}

          {rep.findings.length === 0 && (
            <p className="text-sm text-muted">No sentence to show: nothing from the register was named in the Methods.</p>
          )}

          <CitingPapers
            rep={rep}
            entry={desc.state === "ok" ? desc.data.by_report[rep.id] : undefined}
            fileState={desc.state}
            generatedAt={desc.state === "ok" ? desc.data.generated_at : undefined}
          />
        </div>

        <PaperFacts rep={rep} scannedAt={r.data.meta.generated_at} />
      </div>
    </div>
  );
}
