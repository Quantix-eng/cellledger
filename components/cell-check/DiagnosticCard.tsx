import { ArrowRight, Building2, ExternalLink, FileText, Search, ShieldAlert, TriangleAlert, XCircle } from "lucide-react";
import Link from "next/link";
import { SeverityMark, TIER_SEVERITY } from "@/components/ledger/SeverityMark";
import { SourcesNote } from "@/components/ui/SourcesNote";
import { bankLink, identityOf, isAuthenticStock, type CellIndex, type CellLine, type Via } from "@/lib/cell-search";
import {
  bankUrl,
  CELL_BADGE,
  CELL_CHECK,
  cellosaurusSearchUrl,
  cellosaurusUrl,
  isCellosaurusAc,
  NV_EVIDENCE,
  NV_SOURCE_URL,
  recordLabel,
  doiUrl,
  LITERATURE_COUNTS_URL,
  pubmedUrl,
  SOURCES,
  usageAdvice,
} from "@/lib/copy";
import { formatDate, formatStamp } from "@/lib/format";
import type { Severity, Tier } from "@/lib/schemas";

const BAND: Record<Severity, string> = {
  critical: "bg-sev-critical",
  high: "bg-sev-high",
  medium: "bg-sev-medium",
  low: "bg-sev-low",
  info: "bg-sev-info",
  none: "bg-sev-none",
};

const VIA_LABEL: Record<Via["kind"], string> = {
  name: "Matched on its name",
  ac: "Matched on the Cellosaurus accession",
  alias: "Matched on the synonym",
  misspelling: "Matched on a misspelling listed by Cellosaurus",
  catalogue: "Matched on the catalogue number",
};

/** Cellosaurus link templates when loaded, else the short verified list in lib/copy.ts. */
const linkFor = (data: CellIndex, bank: string, id: string) => bankLink(data.banks, bank, id) ?? bankUrl(bank, id);

export function tierBadge(tier: Tier, cello: string) {
  return tier === "CELLOSAURUS_CONTAMINATED" ? CELL_BADGE.CELLOSAURUS_CONTAMINATED(cello) : CELL_BADGE[tier];
}

type Props = { line: CellLine; via: Via | null; data: CellIndex; onPick: (ac: string) => void };

export function DiagnosticCard({ line, via, data, onPick }: Props) {
  const sev = TIER_SEVERITY[line.tier];
  const id = identityOf(line);
  const stockText = line.authentic_stock.map((s) => `${s.bank} ${s.id}`).join(", ") || null;
  const advice = usageAdvice(line.tier, { name: line.name, claimed: id.claimedShort, actual: id.actualShort, stock: stockText });
  const studies = data.studies[line.ac] ?? [];
  const viaText = via && via.kind !== "name" ? `${via.bank ? via.bank + " " : ""}${via.text}` : null;

  return (
    <article aria-labelledby="line-name" className="space-y-6">
      {/* 1. Status and identity, in one glance */}
      <section className="card flex overflow-hidden">
        <div aria-hidden className={`w-1.5 shrink-0 ${BAND[sev]}`} />
        <div className="min-w-0 flex-1 p-6 sm:p-8">
          <div className="flex flex-wrap items-center gap-3">
            <SeverityMark severity={sev} label={tierBadge(line.tier, data.cellosaurus_version)} />
            {line.cellosaurus_status && (
              <span className="text-sm text-muted">
                {CELL_CHECK.status}: {line.cellosaurus_status}
              </span>
            )}
          </div>
          <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <h2 id="line-name" className="text-2xl font-semibold tracking-tight sm:text-3xl">
                {line.name}
              </h2>
              {viaText && (
                <p className="mt-1 text-sm text-muted">
                  {VIA_LABEL[via!.kind]} <span className="font-mono text-ink-2">{viaText}</span>
                  {via!.discontinued && ` (${CELL_CHECK.discontinued})`}
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              <a className="btn" href={cellosaurusUrl(line.ac)}>
                <span className="text-muted">{isCellosaurusAc(line.ac) ? CELL_CHECK.cellosaurusAc : recordLabel(line.ac)}</span>
                <span className="font-mono font-medium">{isCellosaurusAc(line.ac) ? line.ac : "Oste et al. 2024"}</span>
                <ExternalLink aria-hidden className="size-3.5 text-muted" />
              </a>
              {line.iclac_id && (
                <a className="btn" href={SOURCES.iclac.url}>
                  <span className="font-mono font-medium">{line.iclac_id}</span>
                  <ExternalLink aria-hidden className="size-3.5 text-muted" />
                </a>
              )}
            </div>
          </div>

          <Identity line={line} data={data} />
          <Homonyms line={line} onPick={onPick} />
        </div>
      </section>

      {/* 2. What the line can and cannot support */}
      <section aria-labelledby="usage">
        <h3 id="usage" className="text-lg font-semibold tracking-tight">{CELL_CHECK.usageTitle}</h3>
        <div className="mt-3 grid gap-4 md:grid-cols-2">
          <AdviceCol tone="invalid" title={CELL_CHECK.invalidFor} items={advice.invalid} />
          <AdviceCol tone="usable" title={CELL_CHECK.usableFor} items={advice.usable} />
        </div>
        <p className="mt-2 text-sm text-muted">{CELL_CHECK.usageNote}</p>
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_19rem]">
        <div className="min-w-0 space-y-6">
          <Stock line={line} via={via} data={data} claimedType={id.claimedShort} />
          <Evidence line={line} data={data} />
          <Exposure line={line} data={data} />
          <Studies studies={studies} data={data} />
        </div>
        <Identifiers line={line} data={data} />
      </div>
    </article>
  );
}

// ---------------------------------------------------------------------------------------------

function Identity({ line, data }: { line: CellLine; data: CellIndex }) {
  const id = identityOf(line);
  const t2 = line.tier === "ACTIONABLE_REPLACEMENT";
  const record = [line.species.join(", "), line.sex, line.disease[0]].filter(Boolean).join(" · ");

  return (
    <div className="mt-6 border-t border-rule pt-5">
      <h3 className="text-sm font-medium text-ink">{CELL_CHECK.identityTitle}</h3>
      {id.source === "none" ? (
        line.cellosaurus_evidence ? (
          <div className="mt-2 text-sm text-ink-2">
            <p className="text-muted">{CELL_CHECK.identityNotStated}</p>
            <blockquote className="mt-1.5 border-l-2 border-rule-strong pl-3">{line.cellosaurus_evidence}</blockquote>
          </div>
        ) : (
          <p className="mt-2 text-sm text-muted">{CELL_CHECK.noIdentity}</p>
        )
      ) : (
        <>
          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-stretch">
            <div className="min-w-0 flex-1 rounded-lg border border-rule bg-surface px-3.5 py-2.5">
              <p className="text-xs text-muted">{t2 ? CELL_CHECK.t2Claimed : CELL_CHECK.claimed}</p>
              <p className={`mt-0.5 text-[17px] ${t2 ? "font-semibold text-ink" : "text-ink-2 line-through decoration-muted/60"}`}>
                {id.claimed ?? CELL_CHECK.unknown}
              </p>
            </div>
            <ArrowRight aria-hidden className="size-4 shrink-0 rotate-90 self-center text-muted sm:rotate-0" />
            <div className="min-w-0 flex-1 rounded-lg border border-sev-critical/25 bg-sev-critical-soft px-3.5 py-2.5">
              <p className="text-xs text-sev-critical">{t2 ? CELL_CHECK.t2Actual : CELL_CHECK.actual}</p>
              <p className="mt-0.5 text-[17px] font-semibold text-ink">{id.actual ?? CELL_CHECK.unknown}</p>
              {id.contaminant && (
                <p className="mt-0.5 text-sm text-ink-2">
                  {CELL_CHECK.contaminant}:{" "}
                  {id.contaminant.ac ? (
                    <a className="link" href={cellosaurusUrl(id.contaminant.ac)}>
                      {id.contaminant.name} ({id.contaminant.ac})
                    </a>
                  ) : (
                    id.contaminant.name
                  )}
                </p>
              )}
            </div>
          </div>
          {line.via_parent_line && <p className="mt-2 text-sm text-ink-2">{CELL_CHECK.viaParent}</p>}
        </>
      )}
      {(id.source !== "none" || record) && (
        <SourcesNote>
          {id.source !== "none" && (
            <p>{id.source === "iclac" ? CELL_CHECK.identityFromIclac(data.iclac_version) : CELL_CHECK.identityFromCellosaurus}</p>
          )}
          {record && (
            <p>
              {CELL_CHECK.record(data.cellosaurus_version)}: <span className="text-ink-2">{record}</span>
            </p>
          )}
        </SourcesNote>
      )}
    </div>
  );
}

function Homonyms({ line, onPick }: { line: CellLine; onPick: (ac: string) => void }) {
  if (!line.homonyms_outside.length && !line.homonyms_inside.length && !line.disambiguation) return null;
  return (
    <div className="mt-5 space-y-2 rounded-lg border border-sev-medium/25 bg-sev-medium-soft px-4 py-3 text-sm text-ink-2">
      {line.disambiguation && <p>{line.disambiguation}</p>}
      {line.homonyms_outside.length > 0 && (
        <p className="flex gap-2">
          <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-sev-medium" />
          <span>
            {CELL_CHECK.homonymOutside}{" "}
            {line.homonyms_outside.map((ac, i) => (
              <span key={ac}>
                {i > 0 && ", "}
                <a className="link font-mono" href={cellosaurusUrl(ac)}>{ac}</a>
              </span>
            ))}
          </span>
        </p>
      )}
      {line.homonyms_inside.length > 0 && (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span>{CELL_CHECK.homonymInside}</span>
          {line.homonyms_inside.map((ac) => (
            <button key={ac} type="button" onClick={() => onPick(ac)} className="link font-mono">
              {ac}
            </button>
          ))}
        </p>
      )}
    </div>
  );
}

export function AdviceCol({ tone, title, items }: { tone: "invalid" | "usable"; title: string; items: string[] }) {
  const invalid = tone === "invalid";
  const Icon = invalid ? XCircle : TriangleAlert;
  return (
    <div className={`card px-5 py-5 ${invalid ? "border-sev-critical/20" : "border-sev-medium/25"}`}>
      <p className={`flex items-center gap-2 text-[17px] font-semibold ${invalid ? "text-sev-critical" : "text-sev-medium"}`}>
        <Icon aria-hidden className="size-[18px]" />
        {title}
      </p>
      <ul className="mt-3 space-y-2 text-sm leading-relaxed text-ink-2">
        {items.map((t) => (
          <li key={t} className="flex gap-2">
            <span aria-hidden className={`mt-2 size-1.5 shrink-0 rounded-full ${invalid ? "bg-sev-critical/60" : "bg-sev-medium/60"}`} />
            <span>{t}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Panel({ icon, title, children }: { icon: React.ReactNode; title: string; children: React.ReactNode }) {
  return (
    <section className="card px-5 py-5 sm:px-6">
      <h3 className="flex items-center gap-2.5 text-[17px] font-semibold">
        <span aria-hidden className="grid size-8 place-items-center rounded-lg bg-brand-soft text-brand">{icon}</span>
        {title}
      </h3>
      <div className="mt-3 text-sm leading-relaxed text-ink-2">{children}</div>
    </section>
  );
}

function Stock({ line, via, data, claimedType }: { line: CellLine; via: Via | null; data: CellIndex; claimedType: string | null }) {
  const searched = via?.kind === "catalogue" ? `${via.bank} ${via.text}` : null;
  return (
    <Panel icon={<Building2 className="size-[18px]" />} title={CELL_CHECK.actionTitle}>
      {line.tier === "ACTIONABLE_REPLACEMENT" && (
        <>
          <p>{CELL_CHECK.stockIntro(data.iclac_version)}</p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {line.authentic_stock.map((s) => {
              const url = linkFor(data, s.bank, s.id);
              return (
                <li key={s.bank + s.id}>
                  {url ? (
                    <a className="btn" href={url}>
                      <span className="text-muted">{s.bank}</span>
                      <span className="font-mono font-medium">{s.id}</span>
                      <ExternalLink aria-hidden className="size-3.5 text-muted" />
                    </a>
                  ) : (
                    <span className="btn cursor-default hover:border-rule-strong hover:bg-surface" title={CELL_CHECK.stockNoLink}>
                      <span className="text-muted">{s.bank}</span>
                      <span className="font-mono font-medium">{s.id}</span>
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
          {line.authentic_stock.some((s) => !linkFor(data, s.bank, s.id)) && <p className="mt-2 text-sm text-muted">{CELL_CHECK.stockNoLink}</p>}
          <p className="mt-3">{CELL_CHECK.stockOrder}</p>
          {searched && (
            <p className="mt-2 font-medium text-ink">
              {isAuthenticStock(line, via) ? CELL_CHECK.searchedIsStock(searched) : CELL_CHECK.searchedNotStock(searched)}
            </p>
          )}
        </>
      )}
      {line.tier === "CRITICAL_NO_STOCK" && (
        <>
          <p className="flex gap-2 font-medium text-ink">
            <ShieldAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-sev-critical" />
            {CELL_CHECK.noStock(data.iclac_version)}
          </p>
          {claimedType ? (
            <>
              <p className="mt-3">{CELL_CHECK.alternatives(claimedType)}</p>
              <a className="btn mt-3" href={cellosaurusSearchUrl(claimedType)}>
                <Search aria-hidden className="size-4 text-brand" />
                {CELL_CHECK.alternativesLink(claimedType)}
                <ExternalLink aria-hidden className="size-3.5 text-muted" />
              </a>
            </>
          ) : (
            <p className="mt-3">{CELL_CHECK.alternativesNone}</p>
          )}
        </>
      )}
      {line.tier === "CELLOSAURUS_CONTAMINATED" && <p>{CELL_CHECK.cellosaurusOnly(data.iclac_version)}</p>}
    </Panel>
  );
}

function PubmedLinks({ ids, dois = [] }: { ids: string[]; dois?: string[] }) {
  return (
    <span className="flex flex-wrap gap-x-3 gap-y-1">
      {ids.map((p) => (
        <a key={p} className="link font-mono text-[15px]" href={pubmedUrl(p)}>PMID {p}</a>
      ))}
      {dois.map((d) => (
        <a key={d} className="link font-mono text-[15px]" href={doiUrl(d)}>doi:{d}</a>
      ))}
    </span>
  );
}

function Evidence({ line, data }: { line: CellLine; data: CellIndex }) {
  const f = line.iclac;
  return (
    <Panel icon={<FileText className="size-[18px]" />} title={CELL_CHECK.evidenceTitle}>
      <div className="space-y-4">
        {f && (
          <div>
            <p className="eyebrow">{CELL_CHECK.iclacEvidence(data.iclac_version)}</p>
            <dl className="mt-1.5 grid gap-x-4 gap-y-1 sm:grid-cols-[7rem_minmax(0,1fr)]">
              {f.reported_by && (
                <>
                  <dt className="text-muted">{CELL_CHECK.reportedBy}</dt>
                  <dd>{f.reported_by}</dd>
                </>
              )}
              <dt className="text-muted">{CELL_CHECK.references}</dt>
              <dd>
                {f.reference_pubmed.length || f.reference_doi.length ? (
                  <PubmedLinks ids={f.reference_pubmed} dois={f.reference_doi} />
                ) : (
                  CELL_CHECK.noReference
                )}
              </dd>
            </dl>
            <a className="link mt-1.5 inline-block text-[15px]" href={SOURCES.iclac.url}>{CELL_CHECK.iclacNotes}</a>
          </div>
        )}
        {line.tier === "NON_VERIFIABLE" && (
          <div>
            <p className="eyebrow">{NV_EVIDENCE.eyebrow}</p>
            <p className="mt-1.5">{NV_EVIDENCE.text}</p>
            <a className="link mt-1.5 inline-block text-[15px]" href={NV_SOURCE_URL}>{NV_EVIDENCE.link}</a>
          </div>
        )}
        {line.cellosaurus_evidence && (
          <div>
            <p className="eyebrow">{CELL_CHECK.cellosaurusEvidence} (v{data.cellosaurus_version})</p>
            <blockquote className="mt-1.5 border-l-2 border-rule-strong pl-3">{line.cellosaurus_evidence}</blockquote>
            {line.evidence_pubmed.length > 0 && (
              <div className="mt-1.5">
                <PubmedLinks ids={line.evidence_pubmed} />
              </div>
            )}
          </div>
        )}
      </div>
    </Panel>
  );
}

function Exposure({ line, data }: { line: CellLine; data: CellIndex }) {
  const e = line.exposure;
  const lit = data.literature;
  return (
    <section className="card px-5 py-5 sm:px-6">
      <h3 className="text-[17px] font-semibold">{CELL_CHECK.exposureTitle}</h3>
      {e && lit ? (
        <>
          <dl className="mt-3 grid grid-cols-2 gap-4">
            <Count value={e.journals} label={CELL_CHECK.exposureJournals} />
            <Count value={e.preprints} label={CELL_CHECK.exposurePreprints} />
          </dl>
          <p className="mt-3 text-sm text-ink-2">{CELL_CHECK.exposureCaveat}</p>
          <SourcesNote className="mt-2">
            <p>{CELL_CHECK.exposureTerm(e.term)}</p>
            <p>
              {lit.source} ({SOURCES.europepmc.name}), {lit.window}, measured {formatDate(lit.measured_on)}.{" "}
              <a className="link" href={LITERATURE_COUNTS_URL}>{CELL_CHECK.exposureQueries}</a>
            </p>
          </SourcesNote>
        </>
      ) : (
        <p className="mt-2 text-sm text-muted">{CELL_CHECK.exposureNone}</p>
      )}
    </section>
  );
}

function Count({ value, label }: { value: number | null; label: string }) {
  return (
    <div className="flex flex-col-reverse">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="tnum text-2xl font-semibold text-ink">{value == null ? "–" : value.toLocaleString("en-US")}</dd>
    </div>
  );
}

function Studies({ studies, data }: { studies: CellIndex["studies"][string]; data: CellIndex }) {
  const counted = studies.filter((s) => s.counted);
  const other = studies.filter((s) => !s.counted);
  const scanDate = data.scan ? formatStamp(data.scan.generated_at) : "not available";
  return (
    <section className="card px-5 py-5 sm:px-6">
      <h3 className="text-[17px] font-semibold">
        {CELL_CHECK.studiesTitle} <span className="tnum font-normal text-muted">({counted.length})</span>
      </h3>
      {studies.length === 0 ? (
        <p className="mt-2 text-sm text-muted">{CELL_CHECK.studiesNone(scanDate)}</p>
      ) : (
        <>
          {counted.length > 0 && <StudyList items={counted} />}
          {other.length > 0 && (
            <details className="mt-3">
              <summary className="cursor-pointer text-sm text-brand-strong">
                {CELL_CHECK.studiesNotCounted} ({other.length})
              </summary>
              <StudyList items={other} />
            </details>
          )}
        </>
      )}
      <p className="mt-3 text-sm text-muted">
        {CELL_CHECK.studiesCaveat} Last scan: {scanDate}.
      </p>
    </section>
  );
}

function StudyList({ items }: { items: CellIndex["studies"][string] }) {
  return (
    <ul className="mt-3 divide-y divide-rule rounded-lg border border-rule">
      {items.map((s) => (
        <li key={s.id}>
          <Link
            href={`/report/${encodeURIComponent(s.id)}`}
            className="flex items-start gap-3 px-3.5 py-2.5 transition-colors hover:bg-brand-soft/60"
          >
            <span className="pt-0.5"><SeverityMark severity={s.severity} /></span>
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2 text-sm text-ink">{s.title}</span>
              <span className="text-xs text-muted">{s.doc} · {formatDate(s.date)}</span>
            </span>
            <ArrowRight aria-hidden className="mt-1 size-4 shrink-0 text-muted" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

function Identifiers({ line, data }: { line: CellLine; data: CellIndex }) {
  const synonyms = line.aliases.filter((a) => a !== line.name);
  return (
    <aside className="card h-fit px-5 py-5 text-sm">
      <h3 className="text-[17px] font-semibold">{CELL_CHECK.idsTitle}</h3>
      <dl className="mt-3 space-y-3">
        <Row label={isCellosaurusAc(line.ac) ? CELL_CHECK.cellosaurusAc : recordLabel(line.ac)}>
          <a className="link font-mono" href={cellosaurusUrl(line.ac)}>{isCellosaurusAc(line.ac) ? line.ac : "Oste et al. 2024"}</a>
        </Row>
        {line.iclac_id && (
          <Row label={CELL_CHECK.iclacId}>
            <a className="link font-mono" href={SOURCES.iclac.url}>{line.iclac_id}</a>
            {line.iclac_table && <span className="text-muted"> · Table {line.iclac_table}</span>}
          </Row>
        )}
        {line.cellosaurus_status && <Row label={CELL_CHECK.status}>{line.cellosaurus_status}</Row>}
        {synonyms.length > 0 && <Row label={CELL_CHECK.synonyms}>{synonyms.join(", ")}</Row>}
        {line.catalogue.length > 0 && (
          <Row label={CELL_CHECK.catalogue}>
            <ul className="space-y-0.5">
              {line.catalogue.map((c) => {
                const url = linkFor(data, c.bank, c.id);
                return (
                  <li key={c.bank + c.id} className={c.discontinued ? "text-muted" : ""}>
                    <span className="text-muted">{c.bank}</span>{" "}
                    {url && !c.discontinued ? (
                      <a className="link font-mono" href={url}>{c.id}</a>
                    ) : (
                      <span className="font-mono">{c.id}</span>
                    )}
                    {c.discontinued && <span className="text-sm"> ({CELL_CHECK.discontinued})</span>}
                  </li>
                );
              })}
            </ul>
          </Row>
        )}
      </dl>
    </aside>
  );
}

export function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-0.5 text-ink-2">{children}</dd>
    </div>
  );
}
