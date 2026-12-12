import type { Metadata } from "next";
import { loadReports } from "@/lib/reports";

export const metadata: Metadata = { title: "Method and limits" };

// Only content that is already sourced: the limitations written by the scan, and the AI disclosure.
// Precision and recall are added after the human labelling of data/validation_sample_50.csv.
export default function Methodology() {
  const r = loadReports();
  return (
    <div className="mx-auto max-w-3xl px-5 py-12">
      <h1 className="font-serif text-3xl tracking-tight">Method and limits</h1>

      {r.state === "ok" && (
        <section aria-labelledby="limits" className="mt-10">
          <h2 id="limits" className="font-serif text-xl">Known limits</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-ink-2">
            {r.data.meta.limitations.map((l) => <li key={l}>{l}</li>)}
          </ul>
        </section>
      )}

      <section id="ai" aria-labelledby="ai-h" className="mt-10 scroll-mt-8">
        <h2 id="ai-h" className="font-serif text-xl">AI tools used</h2>
        <p className="mt-3 text-ink-2">
          This project was written with the help of Claude Code (Anthropic), declared as the contest rules require.
          No language model decides a flag: detection is deterministic name matching on the Methods section.
        </p>
      </section>
    </div>
  );
}
