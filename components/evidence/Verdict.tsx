import { TriangleAlert } from "lucide-react";
import { SeverityMark } from "@/components/ledger/SeverityMark";
import { REPORT, STATUS, VERIFY, verdictDetail, verdictHeadline } from "@/lib/copy";
import { parseIdentity } from "@/lib/identity";
import type { Finding, Report, Severity } from "@/lib/schemas";
import { CitationExposureLine } from "./CitationExposure";
import { IdentityCompare } from "./IdentityCompare";

// Colour is a second channel only: the band repeats the severity badge, which carries label and shape.
const BAND: Record<Severity, string> = {
  critical: "bg-sev-critical",
  high: "bg-sev-high",
  medium: "bg-sev-medium",
  low: "bg-sev-low",
  info: "bg-sev-info",
  none: "bg-sev-none",
};

export const toVerifyCount = (fs: Finding[]) =>
  fs.reduce((n, f) => n + (f.str_claim ? 1 : 0) + (f.candidates.length > 1 || f.shared_with_other_lines.length + f.shared_with.length > 0 ? 1 : 0), 0);

/** The answer in one glance: severity, one sentence, the key identity fact, and three counts. */
export function Verdict({ rep, counted }: { rep: Report; counted: Finding[] }) {
  const top = counted[0];
  const id = parseIdentity(top?.cellosaurus_evidence);
  const strTop = counted.find((f) => f.str_claim && f.tier === "CRITICAL_NO_STOCK");
  const detail = verdictDetail(rep, rep.stats.sentences);
  const verify = toVerifyCount(counted);

  return (
    <section aria-labelledby="verdict" className="card flex overflow-hidden">
      <div aria-hidden className={`w-1.5 shrink-0 ${BAND[rep.severity]}`} />
      <div className={`grid flex-1 gap-6 p-6 sm:p-8 lg:gap-10 ${counted.length ? "lg:grid-cols-[minmax(0,1fr)_14rem]" : ""}`}>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <SeverityMark severity={rep.severity} />
            {counted.length > 0 && <span className="text-sm text-muted">Status: {STATUS.detected}</span>}
          </div>
          <p id="verdict" className="mt-4 text-xl font-semibold leading-snug tracking-tight text-ink sm:text-2xl">
            {verdictHeadline(rep, counted)}
          </p>
          {top && id.actual && (
            <div className="mt-5 max-w-2xl">
              <IdentityCompare id={id} />
            </div>
          )}
          {strTop && (
            <p className="mt-4 flex gap-2 text-[15px] text-ink">
              <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-sev-medium" />
              <span>
                <span className="font-semibold">{VERIFY.strShort}</span> {VERIFY.strShortBody}
              </span>
            </p>
          )}
          {detail && <p className="mt-3 text-[15px] text-ink-2">{detail}</p>}
          {counted.length > 0 && <p className="mt-4 text-sm text-muted">{REPORT.caveat}</p>}
          <CitationExposureLine oa={rep.openalex} className="mt-3" />
        </div>

        {counted.length > 0 && (
          <dl className="grid grid-cols-3 gap-4 border-t border-rule pt-5 lg:grid-cols-1 lg:content-start lg:border-t-0 lg:border-l lg:pt-0 lg:pl-8">
            <Stat label={REPORT.glance.lines} value={counted.length} />
            <Stat label={REPORT.glance.verify} value={verify} />
            <Stat label={REPORT.glance.sentences} value={rep.stats.sentences} />
          </dl>
        )}
      </div>
    </section>
  );
}

function Stat({ label, value }: { label: string; value: number | undefined }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="tnum mt-0.5 text-2xl font-semibold text-ink">{value ?? "–"}</dd>
    </div>
  );
}
