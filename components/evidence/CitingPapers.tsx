// "Papers citing this one" on a report. Server component: it picks the source of the data.
//   - offline run (public/descendants.json): rendered at once;
//   - a report it does not cover (added on request) with a flagged line and an OpenAlex record:
//     CitingLoader asks /api/citing/[id] after the page has loaded (Methods read from NCBI PMC);
//   - otherwise: one sentence that says why there is nothing to show.
import { Info } from "lucide-react";
import { CITING } from "@/lib/copy";
import { formatDate } from "@/lib/format";
import { countedFindings } from "@/lib/reports";
import type { DescendantsEntry, Report } from "@/lib/schemas";
import { CitingEntryView } from "./CitingEntryView";
import { CitingLoader } from "./CitingLoader";

type Props = {
  rep: Report;
  entry: DescendantsEntry | undefined;
  fileState: "ok" | "missing" | "invalid";
  generatedAt?: string;
};

export function CitingPapers({ rep, entry, fileState, generatedAt }: Props) {
  const year = rep.date?.slice(0, 4) ?? entry?.published_year;
  const canLoad =
    !entry &&
    rep.origin !== "on_demand_pdf" &&
    countedFindings(rep).length > 0 &&
    rep.openalex?.status === "ok" &&
    !!rep.openalex.openalex_id;

  let body: React.ReactNode;
  if (entry) body = <CitingEntryView entry={entry} year={year} />;
  else if (canLoad) body = <CitingLoader id={rep.id} year={year} />;
  else if (fileState === "invalid") body = <p className="text-sm text-muted">{CITING.invalid}</p>;
  else if (countedFindings(rep).length === 0) body = <p className="text-sm text-muted">{CITING.nothingFlagged}</p>;
  else if (rep.openalex?.status === "ok" && rep.openalex.cited_by_count === 0) body = <p className="text-sm text-muted">{CITING.zero(year)}</p>;
  else body = <p className="text-sm text-muted">{rep.origin?.startsWith("on_demand") ? CITING.noOpenAlex : CITING.missing}</p>;

  return (
    <section aria-labelledby="citing" className="card p-5 sm:p-6">
      <h2 id="citing" className="text-lg font-semibold tracking-tight">{CITING.title}</h2>
      <p className="mt-1 text-sm text-muted">{CITING.intro}</p>
      <div className="mt-5">{body}</div>
      <p className="mt-5 flex gap-2 border-t border-rule pt-3 text-xs text-muted">
        <Info aria-hidden className="mt-px size-3.5 shrink-0" />
        <span>
          {CITING.caveat}
          {/* The offline source date only describes a report the offline run actually covered. */}
          {generatedAt && entry && <> {CITING.source(formatDate(generatedAt))}</>}
        </span>
      </p>
    </section>
  );
}
