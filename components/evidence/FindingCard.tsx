import { TriangleAlert } from "lucide-react";
import { SeverityMark } from "@/components/ledger/SeverityMark";
import { cellosaurusUrl, FLAG, notCountedReason, pubmedUrl, STR_SCOPE, TIER, VERIFY } from "@/lib/copy";
import { parseIdentity } from "@/lib/identity";
import type { Finding } from "@/lib/schemas";
import { IdentityCompare } from "./IdentityCompare";
import { Quote } from "./Quote";
import { SourcesNote } from "@/components/ui/SourcesNote";

const AcLink = ({ ac }: { ac: string }) =>
  /^CVCL_/.test(ac) ? <a className="link font-mono" href={cellosaurusUrl(ac)}>{ac}</a> : <span className="font-mono">{ac}</span>;

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <h4 className="eyebrow mb-2">{title}</h4>
      {children}
    </div>
  );
}

/** Register status and where to get cells: the part a lab reads first. Catalogue numbers of the flagged line
 *  live on /cell-line-check only (user decision 2026-12-13): on a paper report they were noise. */
function Stock({ f }: { f: Finding }) {
  const stock = f.authentic_stock ?? [];
  return (
    <div className="space-y-2 text-[17px] text-ink-2">
      <p className="font-medium text-ink">{TIER[f.tier].long}</p>
      <p className="text-sm">{TIER[f.tier].advice}</p>
      {f.tier === "ACTIONABLE_REPLACEMENT" &&
        (stock.length > 0 ? (
          <p className="text-sm">
            <span className="text-muted">Authentic stock: </span>
            <span className="font-mono font-medium text-ink">{stock.map((s) => `${s.bank} ${s.id}`).join(" · ")}</span>
          </p>
        ) : (
          <p className="text-sm text-muted">No bank catalogue number for the authentic stock is recorded in our extract. See the ICLAC register.</p>
        ))}
    </div>
  );
}

/** Points a human must check before concluding: STR contradiction, ambiguous name. */
function ToVerify({ f }: { f: Finding }) {
  const outside = [...f.shared_with, ...f.shared_with_other_lines];
  const alias = f.evidence[0]?.matched_text ?? f.cell_line;
  if (!f.str_claim && f.candidates.length < 2 && outside.length === 0) return null;
  return (
    <div className="rounded-lg border border-sev-medium/25 bg-sev-medium-soft px-4 py-3.5">
      <p className="flex items-center gap-2 text-sm font-semibold text-sev-medium">
        <TriangleAlert aria-hidden className="size-4" /> {VERIFY.title}
      </p>
      <div className="mt-2 space-y-4 text-sm text-ink-2">
        {f.str_claim && (
          <div>
            <p className="mb-2 font-medium text-ink">{f.tier === "CRITICAL_NO_STOCK" ? VERIFY.str : "The Methods claim STR authentication."}</p>
            <Quote sentence={f.str_claim.sentence} tone="warn" />
            <p className="mt-2 text-sm text-muted">{STR_SCOPE[f.str_claim.scope]} {VERIFY.strCaveat}</p>
          </div>
        )}
        {f.candidates.length > 1 && (
          <div>
            <p>{VERIFY.candidates(alias)}</p>
            <ul className="mt-1.5 space-y-1">
              {f.candidates.map((c) => (
                <li key={c.ac} className="flex flex-wrap gap-x-2">
                  <span className="font-mono font-medium text-ink">{c.name}</span>
                  <AcLink ac={c.ac} />
                  <span className="text-muted">· {TIER[c.tier].long}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {outside.length > 0 && (
          <p>
            {VERIFY.homonym}{" "}
            {outside.map((x, i) => (
              <span key={x}>{i > 0 && ", "}<AcLink ac={x} /></span>
            ))}
          </p>
        )}
      </div>
    </div>
  );
}

export function FindingCard({ f, compact = false }: { f: Finding; compact?: boolean }) {
  const [first, ...more] = f.evidence;
  const id = parseIdentity(f.cellosaurus_evidence);
  const m = first?.matched_text;
  const written = m && m.toLowerCase() !== f.cell_line.toLowerCase() ? m : null;

  if (compact) {
    // Named only to exclude or criticise: one line of context and the sentence, nothing more.
    return (
      <article className="rounded-xl border border-rule bg-surface px-5 py-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h3 className="font-mono text-base font-medium">{f.cell_line}</h3>
          <span className="text-sm"><AcLink ac={f.ac} /></span>
          <span className="ml-auto"><SeverityMark severity={f.severity} /></span>
        </div>
        <p className="mt-1 text-sm text-muted">{notCountedReason(f.flags)}</p>
        {first && <div className="mt-3"><Quote sentence={first.sentence} match={first.match} section={first.section} /></div>}
      </article>
    );
  }

  return (
    <article className="card overflow-hidden">
      <header className="flex flex-wrap items-start gap-x-4 gap-y-2 border-b border-rule px-5 py-4 sm:px-6">
        <div className="min-w-0">
          <h3 className="font-mono text-xl font-semibold tracking-tight">{f.cell_line}</h3>
          <p className="mt-1 flex flex-wrap gap-x-2 text-sm text-muted">
            <AcLink ac={f.ac} />
            {f.iclac_id && <span className="font-mono">· {f.iclac_id}</span>}
            <span>· {f.mentions === 1 ? "1 mention" : `${f.mentions} mentions`} in Methods</span>
            {written && <span>· written “{written}” in the paper</span>}
          </p>
          {f.flags.includes("ACKNOWLEDGED_BY_AUTHORS") && (
            <p className="mt-2 text-sm text-ink-2">{FLAG.ACKNOWLEDGED_BY_AUTHORS}</p>
          )}
        </div>
        <span className="ml-auto"><SeverityMark severity={f.severity} /></span>
      </header>

      <div className="space-y-6 px-5 py-5 sm:px-6">
        <div className="grid gap-6 md:grid-cols-2">
          <Block title="Identity (Cellosaurus)">
            {id.actual ? (
              <IdentityCompare id={id} size="sm" />
            ) : f.cellosaurus_evidence ? (
              <p className="text-[17px] text-ink-2">
                {f.cellosaurus_status && <span className="font-medium text-ink">{f.cellosaurus_status}. </span>}
                {f.cellosaurus_evidence}
              </p>
            ) : (
              <p className="text-sm text-muted">No identity note in Cellosaurus for this entry. See the ICLAC register.</p>
            )}
            {f.via_parent_line && !id.viaParent && <p className="mt-2 text-sm text-muted">Flagged through its parent cell line.</p>}
          </Block>
          <Block title="Register status and stock">
            <Stock f={f} />
          </Block>
        </div>

        <ToVerify f={f} />

        <Block title="Where it appears in the Methods">
          {first && <Quote sentence={first.sentence} match={first.match} section={first.section} evidenceType={first.evidence_type} />}
          {more.length > 0 && (
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer text-muted hover:text-ink">
                Show {more.length} more {more.length === 1 ? "sentence" : "sentences"}
              </summary>
              <div className="mt-3 space-y-3">
                {more.map((e, i) => (
                  <Quote key={i} sentence={e.sentence} match={e.match} section={e.section} evidenceType={e.evidence_type} />
                ))}
              </div>
            </details>
          )}
        </Block>
      </div>

      <footer className="border-t border-rule bg-paper/60 px-5 py-3 sm:px-6">
        <SourcesNote className="">
        <p>
        Cellosaurus <AcLink ac={f.ac} />
        {f.iclac_id && <> · ICLAC v14 {f.iclac_id}</>}
        {f.evidence_pubmed.length > 0 && (
          <>
            {" · PubMed "}
            {f.evidence_pubmed.map((p, i) => (
              <span key={p}>{i > 0 && ", "}<a className="link font-mono" href={pubmedUrl(p)}>{p}</a></span>
            ))}
          </>
        )}
        </p>
        {id.actual && f.cellosaurus_evidence && (
          <p>
            <span className="font-medium text-ink-2">Cellosaurus comment as written: </span>
            {f.cellosaurus_status && `${f.cellosaurus_status}. `}{f.cellosaurus_evidence}
          </p>
        )}
        </SourcesNote>
      </footer>
    </article>
  );
}
