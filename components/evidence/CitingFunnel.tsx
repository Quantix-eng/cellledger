import { CITING, SOURCES } from "@/lib/copy";
import { formatDate } from "@/lib/format";
import { SourcesNote } from "@/components/ui/SourcesNote";
import type { DescendantsFile } from "@/lib/schemas";

/** Method page: from citing papers to the ones naming the same line. Every number comes from descendants.json. */
export function CitingFunnel({ d }: { d: DescendantsFile }) {
  const f = d.funnel;
  const rv = f.same_line_review;
  const steps = [
    { n: f.citing_papers, text: `papers indexed in OpenAlex cite one of the ${f.reports_cited} cited reports (of ${f.reports} published)` },
    { n: f.citing_papers_with_pmcid, text: "have full text in Europe PMC" },
    { n: f.citing_papers_methods_read, text: "have a Methods section the engine could read" },
    {
      n: f.citing_papers_same_line,
      text: `name the same listed line as the paper they cite: ${rv.confirmed} confirmed by human review, ${rv.pending} pending${rv.unsure ? `, ${rv.unsure} unsure` : ""}${f.rejected_by_review ? `, ${f.rejected_by_review} rejected` : ""}`,
      last: true,
    },
  ];
  const max = Math.max(1, steps[0].n);
  return (
    <section aria-labelledby="citing-h" className="mt-16">
      <h2 id="citing-h" className="scroll-mt-24 text-2xl font-semibold tracking-tight sm:text-3xl">{CITING.funnelTitle}</h2>
      <p className="mt-3 text-ink-2">
        For every published report, <a className="link" href={SOURCES.openalex.url}>OpenAlex</a> lists the papers that
        cite it. When a citing paper has open full text in <a className="link" href={SOURCES.europepmc.url}>Europe PMC</a>,
        the same frozen engine (v{d.engine_version}) reads its Methods section. One level only. These papers are not part
        of any statistic above.
      </p>
      <ol className="mt-4 space-y-3">
        {steps.map((s) => (
          <li key={s.text}>
            <p className="text-ink-2">
              <span className="tnum mr-1.5 text-xl font-semibold text-ink">{s.n.toLocaleString("en-US")}</span>
              {s.text}
            </p>
            <div className="mt-1 h-2 rounded bg-rule/50" aria-hidden>
              <div
                className={`h-2 rounded ${s.last ? "bg-sev-medium" : "bg-brand"}`}
                style={{ width: `${Math.max(1, (s.n / max) * 100)}%` }}
              />
            </div>
          </li>
        ))}
      </ol>
      <ul className="mt-5 list-disc space-y-3 pl-5 text-ink-2">
        {d.limitations.map((l) => <li key={l}>{l}</li>)}
      </ul>
      <SourcesNote>
        <p>{CITING.source(formatDate(d.generated_at))}</p>
      </SourcesNote>
    </section>
  );
}
