import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FindingCard } from "@/components/evidence/FindingCard";
import { NextSteps } from "@/components/evidence/NextSteps";
import { PaperFacts } from "@/components/evidence/PaperFacts";
import { Verdict } from "@/components/evidence/Verdict";
import { lineNames } from "@/components/ledger/LedgerRow";
import { DataState } from "@/components/ui/DataState";
import { docTypeLabel, REPORT } from "@/lib/copy";
import { cleanTitle, formatDate } from "@/lib/format";
import { countedFindings, findReport, loadReports } from "@/lib/reports";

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

// Reading order, most to least important:
//   1. what this page is and which paper      (header)
//   2. the answer in one glance               (verdict)
//   3. what to do, by reader                  (next steps)
//   4. the evidence, one card per cell line   (findings) + paper and scan facts (sidebar)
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
        </div>

        <PaperFacts rep={rep} scannedAt={r.data.meta.generated_at} />
      </div>
    </div>
  );
}
