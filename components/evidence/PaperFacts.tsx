import Link from "next/link";
import { docTypeLabel, europepmcUrl, METHODS_STATUS, ON_DEMAND, pdfServer, REPORT, SELECTION } from "@/lib/copy";
import { formatDate, formatStamp, plural } from "@/lib/format";
import type { Report } from "@/lib/schemas";
import { CitationExposure } from "./CitationExposure";

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 text-sm text-ink">{children}</dd>
    </div>
  );
}

// Sidebar: facts about the paper and the scan. Secondary to the verdict, always one glance away.
export function PaperFacts({ rep, scannedAt }: { rep: Report; scannedAt: string }) {
  const targeted = rep.selection?.startsWith("targeted");
  const targetLine = rep.selection?.split(":")[1];
  const weekly = rep.selection?.startsWith("weekly:");
  return (
    <aside className="space-y-5 lg:sticky lg:top-20 lg:self-start">
      <section aria-labelledby="about" className="card px-5 py-5">
        <h2 id="about" className="eyebrow">About this paper</h2>
        <dl className="mt-4 space-y-3.5">
          <Fact label="Type">{docTypeLabel(rep)}</Fact>
          <Fact label="Published">{formatDate(rep.date)}</Fact>
          {rep.doi && (
            <Fact label="DOI">
              <a className="link break-all font-mono text-[15px]" href={rep.url ?? `https://doi.org/${rep.doi}`}>{rep.doi}</a>
            </Fact>
          )}
          {rep.europepmc_id && (
            <Fact label="Full text">
              <a className="link" href={europepmcUrl(rep.europepmc_id)}>Europe PMC {rep.pmcid ?? rep.europepmc_id}</a>
            </Fact>
          )}
          {rep.fulltext_source && <Fact label={ON_DEMAND.textSource}>{pdfServer(rep) ? ON_DEMAND.pdfSourceBadge(pdfServer(rep)!).replace(/^Source: /, "") : rep.fulltext_source}</Fact>}
          {rep.preprint_doi && (
            <Fact label={ON_DEMAND.submittedPreprint}>
              <a className="link break-all font-mono text-[15px]" href={`https://doi.org/${rep.preprint_doi}`}>{rep.preprint_doi}</a>
            </Fact>
          )}
          {rep.published_doi && (
            <Fact label={ON_DEMAND.publishedVersion}>
              <a className="link break-all font-mono text-[15px]" href={`https://doi.org/${rep.published_doi}`}>{rep.published_doi}</a>
            </Fact>
          )}
          <CitationExposure oa={rep.openalex} />
          {rep.selection && !rep.origin && (
            <Fact label={REPORT.howFound}>
              {targeted ? SELECTION.targeted : weekly ? SELECTION.weekly : SELECTION.general}
              <span className="block text-sm text-muted">
                {targeted && targetLine ? REPORT.targetedNote(targetLine) : weekly && targetLine ? REPORT.weeklyNote(targetLine) : REPORT.generalNote}
              </span>
            </Fact>
          )}
        </dl>
      </section>

      <section aria-labelledby="scan" className="card px-5 py-5">
        <h2 id="scan" className="eyebrow">Scan</h2>
        <dl className="mt-4 space-y-3.5">
          <Fact label={rep.origin ? ON_DEMAND.checkedOn : "Scan date"}>{formatStamp(rep.added_at ?? scannedAt)}</Fact>
          <Fact label="Methods">
            {METHODS_STATUS[rep.methods_status] ?? rep.methods_status}
            {rep.stats.sentences != null && <span className="text-muted"> ({plural(rep.stats.sentences, "sentence")})</span>}
          </Fact>
          {rep.stats.engine && <Fact label="Detector">CellLedger v{rep.stats.engine}</Fact>}
        </dl>
      </section>

      <section aria-labelledby="how" className="px-1">
        <h2 id="how" className="eyebrow">How to read this report</h2>
        <ul className="mt-3 space-y-2 text-sm text-ink-2">
          {REPORT.howToRead.map((t) => (
            <li key={t} className="flex gap-2"><span aria-hidden className="text-muted">·</span>{t}</li>
          ))}
        </ul>
        <Link className="link mt-3 inline-block text-sm" href="/methodology">Method and limits</Link>
      </section>
    </aside>
  );
}
