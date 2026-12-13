import { TrendingUp } from "lucide-react";
import { SOURCES, TREND } from "@/lib/copy";
import { formatDate } from "@/lib/format";
import type { FileState } from "@/lib/extras";
import type { TrendFile } from "@/lib/schemas";
import { SourcesNote } from "@/components/ui/SourcesNote";
import { TrendChart } from "./TrendChart";

/** One sentence computed from the data: peak, then the last complete year. Never typed by hand. */
function headline(d: TrendFile) {
  const s = d.series[0];
  const done = s.points.filter((p) => p.complete && p.per_100k != null);
  if (!done.length) return null;
  const peak = done.reduce((a, b) => (b.per_100k! > a.per_100k! ? b : a));
  const last = done[done.length - 1];
  const ref = s.points.find((p) => p.year === d.reference.year);
  return (
    `${s.name} mentions peaked in ${peak.year} at ${peak.per_100k!.toFixed(1)} per 100,000 records` +
    (ref?.per_100k != null && peak.year > d.reference.year ? `, ${peak.year - d.reference.year} years after ${d.reference.year}` : "") +
    `. In ${last.year} they were still ${last.per_100k!.toFixed(1)} per 100,000: ${last.mentions.toLocaleString("en-US")} records.`
  );
}

export function TrendCard({ state }: { state: FileState<TrendFile> }) {
  if (state.state !== "ok") {
    return state.state === "invalid" ? (
      <p className="card px-5 py-4 text-sm text-muted">The trend file could not be read, so the chart is not shown. {state.reason}</p>
    ) : null;
  }
  const d = state.data;
  const measuredOn = formatDate(d.measured_on);
  const line = headline(d);
  return (
    <figure className="card p-5 sm:p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id="trend-h" className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
          <TrendingUp aria-hidden className="size-5 text-brand" />
          {TREND.title}
        </h2>
        <span className="rounded-full bg-sev-medium-soft px-2.5 py-0.5 text-xs font-medium text-sev-medium">{TREND.label}</span>
      </div>
      <p className="mt-2 max-w-3xl text-[17px] text-ink-2">{TREND.intro}</p>
      {line && <p className="mt-2 max-w-3xl text-[17px] font-medium text-ink">{line}</p>}

      <div className="mt-5">
        <TrendChart data={d} />
      </div>

      <figcaption className="mt-4 border-t border-rule pt-3 text-base text-muted">
        <p>
          Source: <a className="link" href={SOURCES.europepmc.url}>Europe PMC</a>, measured {measuredOn}.{" "}
          {TREND.label[0].toUpperCase() + TREND.label.slice(1)}: a name can appear in a citation, a critique or a list.
        </p>
        <SourcesNote className="mt-2">
        <p>
          Europe PMC REST search: records matching the quoted name divided by all records of the same year, pool{" "}
          <code>{d.pool}</code>.
        </p>
        <p>
          Both lines are in ICLAC v14 Table 1 and are HeLa derivatives (Cellosaurus):{" "}
          {d.series.map((s, i) => (
            <span key={s.name}>
              {i > 0 && "; "}
              {s.name} was sold as {s.claimed_identity} ({s.iclac_id})
            </span>
          ))}
          . {TREND.undercount}
        </p>
        <p>{TREND.excluded(d.incomplete_year, measuredOn)}</p>
        <p>
          Reference line: <a className="link" href={d.reference.url}>{d.reference.citation}</a>
        </p>
        </SourcesNote>
      </figcaption>

      <details className="mt-3 text-base">
        <summary className="cursor-pointer text-ink-2 hover:text-ink">{TREND.table}</summary>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-muted">
              <tr>
                <th className="py-1.5 pr-3 font-medium">Year</th>
                {d.series.map((s) => (
                  <th key={s.name} className="py-1.5 pr-3 font-medium">{s.name}: records (per 100,000)</th>
                ))}
                <th className="py-1.5 font-medium">All records</th>
              </tr>
            </thead>
            <tbody className="tnum">
              {d.series[0].points.map((p, i) => (
                <tr key={p.year} className="border-t border-rule">
                  <td className="py-1 pr-3">{p.year}{p.complete ? "" : " (incomplete)"}</td>
                  {d.series.map((s) => (
                    <td key={s.name} className="py-1 pr-3">
                      {s.points[i].mentions.toLocaleString("en-US")} ({s.points[i].per_100k?.toFixed(1) ?? "n/a"})
                    </td>
                  ))}
                  <td className="py-1">{p.pool.toLocaleString("en-US")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
