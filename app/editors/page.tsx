import { Download, ExternalLink, ShieldAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ApiTry, type ApiExample } from "@/components/editors/ApiTry";
import { DATA_ATTRIBUTION, EDITORS, REPO_URL } from "@/lib/copy";
import { loadReports } from "@/lib/reports";

export const metadata: Metadata = {
  title: EDITORS.title,
  description: EDITORS.lead,
};

// Static page. The paper example is a report already in the ledger (instant, no quota), taken from the
// scan's own demo choice so it is never invented.
export default function EditorsPage() {
  const r = loadReports();
  const examples: ApiExample[] = [
    { label: EDITORS.examples.cell, query: "cell=SMMC-7721" },
    { label: EDITORS.examples.stock, query: "cell=ATCC%20HTB-19" },
  ];
  if (r.state === "ok") {
    const demoId = r.data.meta.demo_candidates.l02_or_smmc7721;
    const rep = r.data.reports.find((x) => x.id === demoId && x.doi) ?? r.data.reports.find((x) => x.doi && x.severity === "high");
    if (rep?.doi) examples.push({ label: EDITORS.examples.paper, query: `doi=${rep.doi}` });
  }
  const precision = r.state === "ok" && typeof r.data.meta.honesty?.precision_recall === "object" ? r.data.meta.honesty.precision_recall.detection_precision.all_detections_A1_A2 : null;

  return (
    <div className="mx-auto max-w-4xl px-5 py-12">
      <p className="eyebrow text-brand-strong">{EDITORS.eyebrow}</p>
      <h1 className="mt-2 text-4xl font-semibold tracking-tight sm:text-5xl">{EDITORS.title}</h1>
      <p className="mt-4 max-w-2xl text-[18px] leading-relaxed text-ink-2">{EDITORS.lead}</p>

      <section aria-labelledby="try" className="mt-10">
        <h2 id="try" className="text-xl font-semibold tracking-tight">{EDITORS.tryTitle}</h2>
        <p className="mt-1 text-sm text-muted">{EDITORS.tryHint}</p>
        <div className="mt-4">
          <ApiTry examples={examples} />
        </div>
      </section>

      <section aria-labelledby="honesty" className="mt-10 rounded-xl border border-sev-medium/30 bg-sev-medium-soft px-5 py-5">
        <h2 id="honesty" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
          <ShieldAlert aria-hidden className="size-5 text-sev-medium" />
          {EDITORS.honestyTitle}
        </h2>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-ink-2">
          {precision && (
            <li>
              Measured precision: {precision.k}/{precision.n} detections correct
              {precision.wilson95 && ` (95% interval ${Math.round(precision.wilson95[0] * 100)}-${Math.round(precision.wilson95[1] * 100)}%)`}, one
              labeller, not blind. <Link href="/methodology" className="link">How it was measured</Link>
            </li>
          )}
          {EDITORS.honesty.map((h) => <li key={h}>{h}</li>)}
        </ul>
      </section>

      <section aria-labelledby="ref" className="mt-10">
        <h2 id="ref" className="text-xl font-semibold tracking-tight">{EDITORS.refTitle}</h2>
        <p className="mt-3 font-mono text-[15px]"><span className="font-semibold">GET</span> /api/v1/check</p>
        <dl className="mt-3 divide-y divide-rule rounded-xl border border-rule">
          {EDITORS.params.map(([k, v]) => (
            <div key={k} className="grid gap-1 px-4 py-2.5 sm:grid-cols-[8rem_1fr]">
              <dt className="font-mono text-[15px] font-medium">{k}</dt>
              <dd className="text-ink-2">{v}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-2 text-sm text-muted">{EDITORS.paramsNote}</p>

        <h3 className="mt-6 font-semibold">Response</h3>
        <dl className="mt-2 divide-y divide-rule rounded-xl border border-rule">
          {EDITORS.fields.map(([k, v]) => (
            <div key={k} className="grid gap-1 px-4 py-2.5 sm:grid-cols-[11rem_1fr]">
              <dt className="font-mono text-[15px] font-medium">{k}</dt>
              <dd className="text-ink-2">{v}</dd>
            </div>
          ))}
        </dl>

        <h3 className="mt-6 font-semibold">{EDITORS.limitsTitle}</h3>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-ink-2">
          {EDITORS.limits.map((l) => <li key={l}>{l}</li>)}
        </ul>
      </section>

      <section aria-labelledby="data" className="mt-10">
        <h2 id="data" className="text-xl font-semibold tracking-tight">{EDITORS.dataTitle}</h2>
        <p className="mt-1 text-ink-2">{EDITORS.dataLead}</p>
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {EDITORS.downloads.map((d) => (
            <li key={d.file} className="card flex flex-col px-5 py-4">
              <a href={d.href} download={d.file} className="btn self-start">
                <Download aria-hidden className="size-4" />
                <span className="font-mono">{d.file}</span>
              </a>
              <p className="mt-2 text-sm text-ink-2">{d.what}</p>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-sm text-ink-2">{DATA_ATTRIBUTION}</p>
        <p className="mt-2 text-sm text-muted">{EDITORS.dataChanges}</p>
        <p className="mt-3 text-sm">
          <a href={REPO_URL} className="link">
            {EDITORS.repo} <ExternalLink aria-hidden className="inline size-3.5" />
          </a>
        </p>
      </section>
    </div>
  );
}
