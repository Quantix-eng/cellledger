import { SeverityMark } from "@/components/ledger/SeverityMark";
import { cellosaurusUrl, FLAG, pubmedUrl, STR_SCOPE, TIER } from "@/lib/copy";
import type { Finding } from "@/lib/schemas";
import { Quote } from "./Quote";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 py-3 sm:grid-cols-[11rem_1fr] sm:gap-6">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="min-w-0 text-[15px] text-ink-2">{children}</dd>
    </div>
  );
}

export function FindingCard({ f }: { f: Finding }) {
  const flags = f.flags.filter((x) => FLAG[x]);
  const [first, ...more] = f.evidence;
  return (
    <article className="rounded-md border border-rule bg-surface">
      <header className="flex flex-wrap items-baseline gap-x-4 gap-y-1 border-b border-rule px-5 py-4">
        <h3 className="font-mono text-lg font-medium">{f.cell_line}</h3>
        <a href={cellosaurusUrl(f.ac)} className="link font-mono text-sm text-ink-2">{f.ac}</a>
        <span className="rounded border border-rule-strong px-2 py-0.5 text-xs text-ink-2">{TIER[f.tier].long}</span>
        <span className="ml-auto"><SeverityMark severity={f.severity} /></span>
      </header>

      <div className="px-5 py-5">
        {flags.length > 0 && (
          <ul className="mb-5 space-y-1.5">
            {flags.map((x) => (
              <li key={x} className="flex gap-2 text-sm text-ink">
                <span aria-hidden className="text-muted">!</span>
                {FLAG[x]}
              </li>
            ))}
          </ul>
        )}

        <p className="eyebrow mb-2">In this preprint</p>
        {first && <Quote sentence={first.sentence} match={first.match} section={first.section} />}
        {more.length > 0 && (
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer text-muted hover:text-ink">
              {more.length} more {more.length === 1 ? "sentence" : "sentences"} ({f.mentions} mentions in Methods)
            </summary>
            <div className="mt-3 space-y-3">
              {more.map((e, i) => <Quote key={i} sentence={e.sentence} match={e.match} section={e.section} />)}
            </div>
          </details>
        )}

        {f.str_claim && (
          <div className="mt-6">
            <p className="eyebrow mb-2">Authentication claim in Methods</p>
            <Quote sentence={f.str_claim.sentence} />
            <p className="mt-2 text-sm text-ink-2">
              {STR_SCOPE[f.str_claim.scope]} A paper may also use STR profiling to reveal a contamination: read the
              context before concluding.
            </p>
          </div>
        )}

        <dl className="mt-6 divide-y divide-rule border-t border-rule">
          <Row label="Register status">
            {TIER[f.tier].long}
            {f.iclac_id && <span className="ml-2 font-mono text-xs text-muted">{f.iclac_id}</span>}
            <p className="mt-1 text-sm text-muted">{TIER[f.tier].advice}</p>
          </Row>
          {(f.cellosaurus_status || f.cellosaurus_evidence) && (
            <Row label="Cellosaurus says">
              {f.cellosaurus_status && <span className="text-ink">{f.cellosaurus_status}. </span>}
              {f.cellosaurus_evidence}
              {f.via_parent_line && (
                <span className="mt-1 block text-sm text-muted">Flagged through its parent cell line.</span>
              )}
              {f.evidence_pubmed.length > 0 && (
                <span className="mt-1 block text-sm">
                  PubMed:{" "}
                  {f.evidence_pubmed.map((p, i) => (
                    <span key={p}>
                      {i > 0 && ", "}
                      <a className="link font-mono" href={pubmedUrl(p)}>{p}</a>
                    </span>
                  ))}
                </span>
              )}
            </Row>
          )}
          {f.tier === "ACTIONABLE_REPLACEMENT" && (
            <Row label="Authentic stock">
              {f.authentic_stock && f.authentic_stock.length > 0 ? (
                <span className="font-mono text-sm">
                  {f.authentic_stock.map((s) => `${s.bank} ${s.id}`).join(" · ")}
                </span>
              ) : (
                <span className="text-sm text-muted">
                  No bank catalogue number is recorded in our extract. See the ICLAC register for the source.
                </span>
              )}
            </Row>
          )}
          {f.shared_with.length > 0 && (
            <Row label="Same name as">
              {f.shared_with.map((ac, i) => (
                <span key={ac}>
                  {i > 0 && ", "}
                  {/^CVCL_/.test(ac) ? <a className="link font-mono text-sm" href={cellosaurusUrl(ac)}>{ac}</a> : ac}
                </span>
              ))}
            </Row>
          )}
        </dl>
      </div>
    </article>
  );
}
