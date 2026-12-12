import type { Metadata } from "next";
import { OPENALEX_LABEL, SOURCES } from "@/lib/copy";
import { loadReports } from "@/lib/reports";

export const metadata: Metadata = { title: "Method and limits" };

// Only content that is already sourced: the limitations written by the scan, and the AI disclosure.
// Precision and recall are added after the human labelling of data/validation_sample_50.csv.
export default function Methodology() {
  const r = loadReports();
  return (
    <div className="mx-auto max-w-3xl px-5 py-12">
      <h1 className="text-3xl font-semibold tracking-tight">Method and limits</h1>

      {r.state === "ok" && (
        <section aria-labelledby="limits" className="mt-10">
          <h2 id="limits" className="text-xl font-semibold">Known limits</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-ink-2">
            {r.data.meta.limitations.map((l) => <li key={l}>{l}</li>)}
          </ul>
        </section>
      )}

      <section aria-labelledby="sources" className="mt-10">
        <h2 id="sources" className="text-xl font-semibold">Sources</h2>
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
            Preprints and full text: <a className="link" href={SOURCES.europepmc.url}>Europe PMC</a> REST API
            (bioRxiv, medRxiv). Citation exposure: <a className="link" href={SOURCES.openalex.url}>OpenAlex</a>{" "}
            <code>cited_by_count</code> of each paper, a dated snapshot of {OPENALEX_LABEL}. Recent papers have had
            little time to be cited.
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
