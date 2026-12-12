import { BadgeCheck, Building2, CircleCheck, ExternalLink, Microscope, TriangleAlert } from "lucide-react";
import { SeverityMark } from "@/components/ledger/SeverityMark";
import { bankLabel, bankLink, type CellIndex, type CleanLine } from "@/lib/cell-search";
import { CLASTR_URL, CELL_CHECK, CLEAN, cellosaurusUrl, pubmedUrl, SOURCES } from "@/lib/copy";
import { AdviceCol, Panel, Row } from "./DiagnosticCard";

type Props = { line: CleanLine; viaText: string | null; data: CellIndex; onPick: (ac: string) => void };

// A line with no known identity problem. Lists the evidence for that, the bank stocks, and the
// limits: absence of a flag is never shown as proof of identity.
export function CleanCard({ line, viaText, data, onPick }: Props) {
  const cello = data.cellosaurus_version;
  const flaggedParent = line.parent ? data.lines.some((l) => l.ac === line.parent!.ac) : false;
  const identity = line.disease[0] ? line.disease[0].toLowerCase() : line.site ? `${line.site.toLowerCase()} cells` : null;
  const advice = CLEAN.usage(identity, line.warn?.status ?? null);
  const active = line.catalogue.filter((c) => !c.discontinued);
  const gone = line.catalogue.filter((c) => c.discontinued);
  const banks = new Set(active.map((c) => c.bank));
  const record = [line.species.join(", "), line.sex, line.category, line.disease.join(", "), line.site && CLEAN.from(line.site)]
    .filter(Boolean)
    .join(" · ");

  return (
    <article aria-labelledby="clean-name" className="space-y-6">
      <section className="card flex overflow-hidden">
        <div aria-hidden className={`w-1.5 shrink-0 ${line.warn ? "bg-sev-low" : "bg-sev-none"}`} />
        <div className="min-w-0 flex-1 p-6 sm:p-8">
          <SeverityMark
            severity={line.warn ? "low" : "none"}
            label={line.warn ? CLEAN.badgeWarn(cello, line.warn.status) : CLEAN.badge(data.iclac_version, cello)}
          />
          <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <h2 id="clean-name" className="text-2xl font-semibold tracking-tight sm:text-3xl">{line.name}</h2>
              {viaText && (
                <p className="mt-1 text-sm text-muted">
                  Matched on <span className="font-mono text-ink-2">{viaText}</span>
                </p>
              )}
            </div>
            <a className="btn" href={cellosaurusUrl(line.ac)}>
              <span className="text-muted">{CELL_CHECK.cellosaurusAc}</span>
              <span className="font-mono font-medium">{line.ac}</span>
              <ExternalLink aria-hidden className="size-3.5 text-muted" />
            </a>
          </div>
          <p className="mt-4 text-[15px] text-ink-2">{line.warn ? CLEAN.leadWarn : CLEAN.lead}</p>
          {record && (
            <p className="mt-2 text-sm text-muted">
              {CLEAN.record(cello)}: <span className="text-ink-2">{record}</span>
            </p>
          )}
        </div>
      </section>

      <section aria-labelledby="clean-usage">
        <h3 id="clean-usage" className="text-lg font-semibold tracking-tight">{CELL_CHECK.usageTitle}</h3>
        <div className="mt-3 grid gap-4 md:grid-cols-2">
          <AdviceCol tone="invalid" title={CELL_CHECK.invalidFor} items={advice.invalid} />
          <AdviceCol tone="usable" title={CELL_CHECK.usableFor} items={advice.usable} />
        </div>
        <p className="mt-2 text-xs text-muted">{CELL_CHECK.usageNote}</p>
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="min-w-0 space-y-6">
          <Panel icon={<BadgeCheck className="size-[18px]" />} title={line.warn ? CLEAN.evidenceTitleWarn : CLEAN.evidenceTitle}>
            <ul className="space-y-2.5">
              <Check ok>
                {CLEAN.notInIclac(data.iclac_version)}{" "}
                <a className="link" href={SOURCES.iclac.url}>{SOURCES.iclac.name}</a>
              </Check>
              {line.iclac_withdrawn && <Check ok>{CLEAN.withdrawn(line.iclac_withdrawn)}</Check>}
              {line.warn ? (
                <Check ok={false}>
                  {CLEAN.warn(cello, line.warn.status)}
                  {line.warn.evidence && (
                    <blockquote className="mt-1.5 border-l-2 border-rule-strong pl-3 text-ink-2">{line.warn.evidence}</blockquote>
                  )}
                  {line.warn.pubmed.length > 0 && (
                    <span className="mt-1 flex flex-wrap gap-x-3">
                      {line.warn.pubmed.map((p) => (
                        <a key={p} className="link font-mono text-[13px]" href={pubmedUrl(p)}>PMID {p}</a>
                      ))}
                    </span>
                  )}
                </Check>
              ) : (
                <Check ok>{CLEAN.noWarn(cello)}</Check>
              )}
              {line.parent && (
                <Check ok={!flaggedParent}>
                  {flaggedParent ? CLEAN.parentFlagged : CLEAN.parentOk}{" "}
                  <button type="button" onClick={() => onPick(line.parent!.ac)} className="link">
                    {line.parent.name} ({line.parent.ac})
                  </button>
                </Check>
              )}
              <Check ok={banks.size > 0} neutral={banks.size === 0}>
                {banks.size > 0 ? CLEAN.banks(banks.size) : CLEAN.noBank}
              </Check>
            </ul>
            <div className="mt-4 flex gap-3 rounded-lg border border-brand/20 bg-brand-soft px-4 py-3 text-ink">
              <Microscope aria-hidden className="mt-0.5 size-4 shrink-0 text-brand" />
              <p>{CLEAN.caveat}</p>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <a className="btn" href={CLASTR_URL}>
                {CLEAN.clastr} <ExternalLink aria-hidden className="size-3.5 text-muted" />
              </a>
              <a className="btn" href={cellosaurusUrl(line.ac)}>
                {CLEAN.entry} <ExternalLink aria-hidden className="size-3.5 text-muted" />
              </a>
            </div>
          </Panel>

          <Panel icon={<Building2 className="size-[18px]" />} title={CLEAN.stockTitle}>
            {active.length ? (
              <>
                <p>{CLEAN.stockIntro}</p>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {active.map((c) => {
                    const url = bankLink(data.banks, c.bank, c.id);
                    const inner = (
                      <>
                        <span className="text-muted">{bankLabel(data.banks, c.bank)}</span>
                        <span className="font-mono font-medium">{c.id}</span>
                      </>
                    );
                    return (
                      <li key={c.bank + c.id}>
                        {url ? (
                          <a className="btn" href={url} title={data.banks?.[c.bank]?.name}>
                            {inner}
                            <ExternalLink aria-hidden className="size-3.5 text-muted" />
                          </a>
                        ) : (
                          <span className="btn cursor-default hover:border-rule-strong hover:bg-surface" title={`${data.banks?.[c.bank]?.name ?? c.bank}: ${CLEAN.stockNoLink}`}>
                            {inner}
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
                <p className="mt-3">{CLEAN.stockAdvice}</p>
                <p className="mt-1 text-xs text-muted">{CLEAN.stockLinks}</p>
              </>
            ) : (
              <p>{CLEAN.noStock}</p>
            )}
            {gone.length > 0 && (
              <p className="mt-3 text-xs text-muted">
                {CLEAN.discontinued}: {gone.map((c) => `${bankLabel(data.banks, c.bank)} ${c.id}`).join(", ")}
              </p>
            )}
          </Panel>
        </div>

        <aside className="card h-fit px-5 py-5 text-sm">
          <h3 className="text-[15px] font-semibold">{CELL_CHECK.idsTitle}</h3>
          <dl className="mt-3 space-y-3">
            <Row label={CELL_CHECK.cellosaurusAc}>
              <a className="link font-mono" href={cellosaurusUrl(line.ac)}>{line.ac}</a>
            </Row>
            {line.synonyms.length > 0 && <Row label={CELL_CHECK.synonyms}>{line.synonyms.join(", ")}</Row>}
            {line.warn && <Row label={CELL_CHECK.status}>{line.warn.status}</Row>}
          </dl>
        </aside>
      </div>
    </article>
  );
}

function Check({ ok, neutral, children }: { ok: boolean; neutral?: boolean; children: React.ReactNode }) {
  const Icon = ok ? CircleCheck : TriangleAlert;
  return (
    <li className="flex gap-2.5">
      <Icon
        aria-label={ok ? "Checked" : neutral ? "Note" : "Caution"}
        className={`mt-0.5 size-4 shrink-0 ${ok ? "text-sev-none" : neutral ? "text-muted" : "text-sev-medium"}`}
      />
      <span className="min-w-0">{children}</span>
    </li>
  );
}
