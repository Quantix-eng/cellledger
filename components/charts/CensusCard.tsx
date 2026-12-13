import { Microscope } from "lucide-react";
import { CENSUS, REPO_URL } from "@/lib/copy";
import { formatDate } from "@/lib/format";
import type { FileState } from "@/lib/extras";
import type { CensusFile } from "@/lib/schemas";
import { SourcesNote } from "@/components/ui/SourcesNote";

const NCBI_PMC = "https://pmc.ncbi.nlm.nih.gov/tools/developers/";

/** Headline count of the census (scripts/census.py). Every number is read from public/census.json. */
export function CensusCard({ state }: { state: FileState<CensusFile> }) {
  if (state.state !== "ok") {
    return state.state === "invalid" ? (
      <p className="card px-5 py-4 text-sm text-muted">The census file could not be read, so its count is not shown. {state.reason}</p>
    ) : null;
  }
  const d = state.data;
  const det = d.detections;
  const p = typeof d.precision_census_sample === "string" ? null : d.precision_census_sample;
  const top = Object.entries(det.top_lines).slice(0, 6);
  return (
    <figure className="card p-5 sm:p-6" aria-labelledby="census-h">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="census-h" className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <Microscope aria-hidden className="size-5 text-brand" />
          {CENSUS.title}
        </h2>
        <span className="rounded-full bg-sev-medium-soft px-2.5 py-0.5 text-xs font-medium text-sev-medium">{CENSUS.label}</span>
      </div>
      <p className="mt-2 max-w-3xl text-[17px] text-ink-2">{CENSUS.intro}</p>

      <div className="mt-5 grid gap-6 md:grid-cols-[minmax(0,1fr)_16rem]">
        <div>
          <p className="text-5xl font-semibold tracking-tight tabular-nums">{det.papers_with_detection.toLocaleString("en-US")}</p>
          <p className="mt-1 text-[17px] font-medium text-ink">{CENSUS.main(det.papers_with_detection)}</p>
          <p className="mt-2 text-[17px] text-ink-2">{CENSUS.table1(det.papers_with_iclac_table1_line)}</p>
          {p ? (
            <p className="mt-3 text-[17px] text-ink-2">
              {CENSUS.measured(p.k, p.n, p.wilson95[0], p.wilson95[1])}{" "}
              {CENSUS.estimate(p.estimated_papers_using_flagged_line[0], p.estimated_papers_using_flagged_line[2])}
            </p>
          ) : (
            <p className="mt-3 text-[17px] text-ink-2">{CENSUS.pending}</p>
          )}
        </div>
        {top.length > 0 && (
          <div>
            <p className="text-sm font-medium text-muted">{CENSUS.topTitle}</p>
            <ul className="mt-2 divide-y divide-rule rounded-lg border border-rule text-base">
              {top.map(([name, n]) => (
                <li key={name} className="flex justify-between gap-3 px-3 py-1.5">
                  <span className="font-mono">{name}</span>
                  <span className="tabular-nums text-ink-2">{n.toLocaleString("en-US")}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <figcaption className="mt-4 border-t border-rule pt-3 text-base text-muted">
        <p>
          Source: <a className="link" href={NCBI_PMC}>NCBI PubMed Central</a>, open-access subset, publication dates{" "}
          {formatDate(d.window[0])} to {formatDate(d.window[1])}; computed {formatDate(d.generated_at.slice(0, 10))}. {CENSUS.lowerBound}
        </p>
        <SourcesNote className="mt-2">
          <p>{d.method.retrieval}.</p>
          <p>Full text: {d.method.full_text}. Engine: {d.method.engine}.</p>
          <p>
            {d.papers.found.toLocaleString("en-US")} papers found, {d.papers.scanned_ok.toLocaleString("en-US")} with a readable Methods
            section; {d.method.lines_searched.toLocaleString("en-US")} lines searched. Papers used to write the rules are excluded.
          </p>
          <p>
            Reproduce: <code>scripts/census.py</code>, output <a className="link" href={`${REPO_URL}/blob/main/public/census.json`}>public/census.json</a>.
          </p>
        </SourcesNote>
      </figcaption>
    </figure>
  );
}
