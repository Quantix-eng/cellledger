import { ExternalLink, Microscope } from "lucide-react";
import { SeverityMark, TIER_SEVERITY } from "@/components/ledger/SeverityMark";
import type { CellIndex, Hit } from "@/lib/cell-search";
import { CELL_BADGE, CELL_CHECK, cellosaurusSearchUrl } from "@/lib/copy";

// A name that is not in the merged register. Says what was checked, and what that does not prove.
// `full`: the whole Cellosaurus list was searched, so the name matches no cell line at all.
export function NotListedCard({
  query,
  similar,
  data,
  full,
  total,
  onPick,
}: {
  query: string;
  similar: Hit[];
  data: CellIndex;
  full: boolean;
  total: number;
  onPick: (ac: string) => void;
}) {
  return (
    <article aria-labelledby="not-listed" className="card flex overflow-hidden">
      <div aria-hidden className="w-1.5 shrink-0 bg-sev-info" />
      <div className="min-w-0 flex-1 p-6 sm:p-8">
        <SeverityMark
          severity="info"
          label={full ? CELL_CHECK.notFoundBadge(data.cellosaurus_version) : CELL_BADGE.notListed(data.iclac_version, data.cellosaurus_version)}
        />
        <h2 id="not-listed" className="mt-4 text-2xl font-semibold tracking-tight">
          {full ? CELL_CHECK.notFoundTitle(query) : CELL_CHECK.notListedTitle(query)}
        </h2>
        <p className="mt-3 max-w-3xl text-[17px] text-ink-2">
          {full ? CELL_CHECK.notFoundScope(total, data.cellosaurus_version) : CELL_CHECK.notListedScope(data.iclac_version, data.cellosaurus_version)}
        </p>
        <p className="mt-2 max-w-3xl text-sm text-muted">{full ? CELL_CHECK.notFoundCaveat : CELL_CHECK.notListedCaveat}</p>

        <div className="mt-5 flex max-w-3xl gap-3 rounded-lg border border-brand/20 bg-brand-soft px-4 py-3 text-sm text-ink">
          <Microscope aria-hidden className="mt-0.5 size-4 shrink-0 text-brand" />
          <p>{CELL_CHECK.notListedStr}</p>
        </div>

        <a className="btn mt-5" href={cellosaurusSearchUrl(query)}>
          {CELL_CHECK.notListedLink(query)}
          <ExternalLink aria-hidden className="size-3.5 text-muted" />
        </a>

        {similar.length > 0 && (
          <div className="mt-6 border-t border-rule pt-4">
            <p className="text-sm text-muted">{CELL_CHECK.similar}</p>
            <ul className="mt-2 flex flex-wrap gap-2">
              {similar.map((h) => (
                <li key={h.line.ac}>
                  <button type="button" onClick={() => onPick(h.line.ac)} className="btn py-1.5">
                    <SeverityMark severity={TIER_SEVERITY[h.line.tier]} label={h.line.name} />
                    <span className="font-mono text-xs text-muted">{h.line.ac}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </article>
  );
}
