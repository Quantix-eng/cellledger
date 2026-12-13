import type { Metadata } from "next";
import { CitingFunnel } from "@/components/evidence/CitingFunnel";
import { CITATION_EXPOSURE, DATA_ATTRIBUTION, OPENALEX_LABEL, PUBLICATION, SOURCES } from "@/lib/copy";
import { loadDescendants } from "@/lib/extras";
import { citationCoverage, flagged, loadReports } from "@/lib/reports";
import type { ValidationMetrics } from "@/lib/schemas";

export const metadata: Metadata = { title: "Method and limits" };

// Every number on this page comes from public/reports.json (meta.honesty), which the offline scan writes
// from data/validation_metrics.json. Nothing is typed by hand here.

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
const interval = (w: [number, number] | null) => (w ? `${pct(w[0])} to ${pct(w[1])}` : "n/a");
const day = (iso: string) => iso.slice(0, 10);

function Figure({ label, k, n, rate, wilson95, note }: {
  label: string; k: number; n: number; rate: number | null; wilson95: [number, number] | null; note?: string;
}) {
  return (
    <tr className="border-t border-rule align-top">
      <td className="py-2.5 pr-4 text-ink-2">
        {label}
        {note && <span className="block text-xs text-muted">{note}</span>}
      </td>
      <td className="py-2.5 pr-4 tabular-nums">{k} of {n}</td>
      <td className="py-2.5 pr-4 tabular-nums">{rate === null ? "n/a" : pct(rate)}</td>
      <td className="py-2.5 tabular-nums text-ink-2">{interval(wilson95)}</td>
    </tr>
  );
}

function Measured({ m }: { m: ValidationMetrics }) {
  const p = m.detection_precision;
  const c = m.general_sample_confirmed;
  const one = (x: number | null | undefined) => (x ? `about 1 in ${Math.round(x)} papers` : "n/a");
  return (
    <section id="measured" aria-labelledby="measured-h" className="mt-10 scroll-mt-8">
      <h2 id="measured-h" className="text-xl font-semibold">Measured results</h2>
      <p className="mt-3 text-ink-2">
        A person checked each detection against the full Methods text. The papers come from a later download than the
        one used to write the detection rules, so none of them was used to tune the rules. Labelled by{" "}
        {m.labelling.labellers.join(", ") || "the team"} on {day(m.computed_at)}, {m.labelling.rows} rows. Intervals are
        95% Wilson.
      </p>

      <h3 className="mt-6 font-semibold">Precision of detections</h3>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="pb-2 pr-4 font-medium">Set</th>
              <th className="pb-2 pr-4 font-medium">Correct</th>
              <th className="pb-2 pr-4 font-medium">Precision</th>
              <th className="pb-2 font-medium">95% interval</th>
            </tr>
          </thead>
          <tbody>
            <Figure label="All detections" k={p.all_detections_A1_A2.k} n={p.all_detections_A1_A2.n}
              rate={p.all_detections_A1_A2.rate} wilson95={p.all_detections_A1_A2.wilson95}
              note={p.all_detections_A1_A2.false_positives_per_100 != null
                ? `${p.all_detections_A1_A2.false_positives_per_100} false positives per 100 detections` : undefined} />
            <Figure label="General sample" k={p.general_sample_A1.k} n={p.general_sample_A1.n}
              rate={p.general_sample_A1.rate} wilson95={p.general_sample_A1.wilson95}
              note="Papers found by a monthly search, not by line name" />
            <Figure label="Papers found by searching a line name" k={p.targeted_search_A2.k} n={p.targeted_search_A2.n}
              rate={p.targeted_search_A2.rate} wilson95={p.targeted_search_A2.wilson95}
              note="Biased towards the names searched: not representative" />
          </tbody>
        </table>
      </div>
      {p.unsure_excluded > 0 && (
        <p className="mt-2 text-xs text-muted">{p.unsure_excluded} detection(s) marked unsure are left out of these figures.</p>
      )}

      <h3 className="mt-6 font-semibold">How often papers use a flagged line</h3>
      <p className="mt-2 text-sm text-ink-2">
        Out of {c.denominator} general-sample papers with a readable Methods section (open-access journal articles,
        2025-2026, mentioning cell lines or cell culture):
      </p>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs uppercase tracking-wide text-muted">
            <tr>
              <th className="pb-2 pr-4 font-medium">Measure</th>
              <th className="pb-2 pr-4 font-medium">Papers</th>
              <th className="pb-2 pr-4 font-medium">Share</th>
              <th className="pb-2 font-medium">95% interval</th>
            </tr>
          </thead>
          <tbody>
            <Figure label="Uses a line from ICLAC v14 or flagged by Cellosaurus"
              k={c.any_problematic_line_used.k} n={c.denominator}
              rate={c.any_problematic_line_used.rate} wilson95={c.any_problematic_line_used.wilson95}
              note={one(c.any_problematic_line_used.papers_per_confirmed_case)} />
            <Figure label="Uses a line with no authentic stock (ICLAC Table 1)"
              k={c.table1_line_used.k} n={c.denominator}
              rate={c.table1_line_used.rate} wilson95={c.table1_line_used.wilson95}
              note={one(c.table1_line_used.papers_per_confirmed_case)} />
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-muted">{c.denominator_note}. These are mentions checked by a person, not a count of
        cells actually used in any lab.</p>

      <h3 className="mt-6 font-semibold">Misses and flag errors</h3>
      <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-ink-2">
        <li>
          A line named outside Methods, not flagged, that a person judged to be a real use:{" "}
          {m.misses.B_name_outside_methods_not_flagged.k} of {m.misses.B_name_outside_methods_not_flagged.n}.
        </li>
        <li>
          Papers with no candidate name, checked as controls, that a person judged to be a real use:{" "}
          {m.misses.C_no_hit_control.k} of {m.misses.C_no_hit_control.n}.
        </li>
        <li>
          “Contradiction to verify” flags (a line with no authentic stock plus an STR claim) that a person confirmed as
          a real contradiction: {m.str_contradiction_precision.k} of {m.str_contradiction_precision.n}. Too few cases to
          give a rate; some flags are false, for example when STR was used to find the contamination.
        </li>
      </ul>
      <p className="mt-3 text-sm text-ink-2">{m.misses.recall_note}</p>

      <h3 className="mt-6 font-semibold">Caveats of the labelling</h3>
      <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-ink-2">
        {m.labelling.caveats.map((x) => <li key={x}>{x}</li>)}
      </ul>
    </section>
  );
}

export default function Methodology() {
  const r = loadReports();
  const desc = loadDescendants();
  const pr = r.state === "ok" ? r.data.meta.honesty?.precision_recall : undefined;

  return (
    <div className="mx-auto max-w-3xl px-5 py-12">
      <h1 className="text-3xl font-semibold tracking-tight">Method and limits</h1>

      <section aria-labelledby="scope" className="mt-6">
        <h2 id="scope" className="text-xl font-semibold">What is scanned</h2>
        <p className="mt-3 text-ink-2">
          Open-access biomedical literature from 2025 to 2026: journal articles and bioRxiv/medRxiv preprints, full text
          from Europe PMC. Only the Methods section is read. A line named in the abstract, the results or the discussion
          is not counted.
        </p>
        {r.state === "ok" && (
          <p className="mt-2 text-sm text-muted">Data generated {day(r.data.meta.generated_at)}, {flagged(r.data).length} studies flagged.</p>
        )}
        {r.state !== "ok" && (
          <p className="mt-2 text-sm text-sev-critical">The scan data could not be loaded{r.state === "invalid" ? `: ${r.reason}` : ""}.</p>
        )}
      </section>

      {r.state === "ok" && (
        <section aria-labelledby="published" className="mt-10">
          <h2 id="published" className="text-xl font-semibold">{PUBLICATION.title}</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-ink-2">
            <li>{PUBLICATION.heldOut}</li>
            {!!r.data.meta.human_review?.excluded_false_positives.length && (
              <li>{PUBLICATION.excluded(r.data.meta.human_review.excluded_false_positives.length)}</li>
            )}
            {!!r.data.meta.human_review?.str_flag_removed.length && (
              <li>{PUBLICATION.strRemoved(r.data.meta.human_review.str_flag_removed.length)}</li>
            )}
            <li>{PUBLICATION.statsNote}</li>
          </ul>
        </section>
      )}

      {pr && typeof pr === "object" && <Measured m={pr} />}
      {typeof pr === "string" && (
        <section aria-labelledby="measured-h" className="mt-10">
          <h2 id="measured-h" className="text-xl font-semibold">Measured results</h2>
          <p className="mt-3 text-ink-2">{pr}</p>
        </section>
      )}

      {desc.state === "ok" && <CitingFunnel d={desc.data} />}

      {r.state === "ok" && (
        <section aria-labelledby="limits" className="mt-10">
          <h2 id="limits" className="text-xl font-semibold">Known limits</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-ink-2">
            {r.data.meta.limitations.map((l) => <li key={l}>{l}</li>)}
          </ul>
        </section>
      )}

      <section aria-labelledby="sources" className="mt-10">
        <h2 id="sources" className="text-xl font-semibold">Sources and attribution</h2>
        <p className="mt-3 text-ink-2">{DATA_ATTRIBUTION}</p>
        <ul className="mt-3 list-disc space-y-2 pl-5 text-ink-2">
          <li>
            <a className="link" href={SOURCES.iclac.url}>ICLAC Register of Misidentified Cell Lines</a>, version 14.
            Capes-Davis A et al. Check your cultures! A list of cross-contaminated or misidentified cell lines. Int J
            Cancer 2010;127(1):1–8. PMID 20143388.
          </li>
          <li>
            <a className="link" href={SOURCES.cellosaurus.url}>Cellosaurus</a> 57.0, CC BY 4.0. Extract with changes:
            filtered and restructured.
          </li>
          <li>
            Full text: <a className="link" href={SOURCES.europepmc.url}>Europe PMC</a> REST API (open-access journal
            articles, bioRxiv and medRxiv preprints). For a paper checked on request, the full text of a journal article is
            read first from <a className="link" href="https://pmc.ncbi.nlm.nih.gov/tools/developers/">NCBI PMC</a> (E-utilities,
            same PMC XML, much faster) and from Europe PMC if NCBI has no usable text. For a bioRxiv or medRxiv preprint
            with no full text there, the <a className="link" href="https://api.biorxiv.org/">bioRxiv API</a> gives the
            latest version and the published version: a published version in PMC is analysed (labelled &ldquo;Published
            version analyzed&rdquo;), otherwise the preprint&rsquo;s public PDF is read once, in memory, and its Methods text
            extracted automatically (labelled &ldquo;auto-extracted&rdquo;). The precision above was measured on Methods
            read from XML, not from PDFs. Citation exposure:{" "}
            <a className="link" href={SOURCES.openalex.url}>OpenAlex</a> <code>cited_by_count</code> of each paper, a
            dated snapshot of {OPENALEX_LABEL}. Recent papers have had little time to be cited.
            {r.state === "ok" && (() => {
              const c = citationCoverage(r.data);
              return (
                <>
                  {" "}{CITATION_EXPOSURE.coverage(c)}
                  {c.from && ` Retrieved ${c.from === c.to ? c.from : `${c.from} to ${c.to}`}.`}
                </>
              );
            })()}
          </li>
        </ul>
      </section>

      <section id="ai" aria-labelledby="ai-h" className="mt-10 scroll-mt-8">
        <h2 id="ai-h" className="text-xl font-semibold">AI tools used</h2>
        <p className="mt-3 text-ink-2">
          This project was written with the help of Claude Code (Anthropic), declared as the contest rules require.
          No language model decides a flag: detection is deterministic name matching on the Methods section.
        </p>
      </section>
    </div>
  );
}
