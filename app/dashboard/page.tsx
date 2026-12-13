import type { Metadata } from "next";
import { lineNames } from "@/components/ledger/LedgerRow";
import { LedgerTable, type TableRow } from "@/components/ledger/LedgerTable";
import { DataState } from "@/components/ui/DataState";
import { ON_DEMAND, pdfServer, sourceLabel } from "@/lib/copy";
import { cleanTitle, formatStamp, plural } from "@/lib/format";
import { loadMergedReports } from "@/lib/audits/merged";
import { countedFindings, flagged } from "@/lib/reports";
import type { Report } from "@/lib/schemas";

export const metadata: Metadata = { title: "Ledger" };

const ID_CHECK = new Set(["HOMONYM_VERIFY_ID", "MULTIPLE_DB_CANDIDATES"]);

/** Link to the article itself: Europe PMC's url (a DOI link), else the DOI, else the Europe PMC record. */
function articleUrl(x: Report) {
  if (x.url) return x.url;
  if (x.doi) return `https://doi.org/${x.doi}`;
  if (x.pmcid) return `https://europepmc.org/article/PMC/${x.pmcid}`;
  if (x.pmid) return `https://europepmc.org/article/MED/${x.pmid}`;
  return null;
}

function toRow(x: Report): TableRow {
  const counted = countedFindings(x);
  const oa = x.openalex?.status === "ok" ? x.openalex : null;
  return {
    id: x.id,
    title: cleanTitle(x.title),
    source: sourceLabel(x.server),
    date: x.date ?? null,
    doi: x.doi?.toLowerCase() ?? null,
    url: articleUrl(x),
    severity: x.severity,
    lines: lineNames(x),
    tiers: [...new Set(counted.map((f) => f.tier))],
    strClaim: counted.some((f) => f.flags.includes("IMPOSSIBLE_STR_CLAIM")),
    idCheck: counted.some((f) => f.flags.some((fl) => ID_CHECK.has(fl))),
    citedBy: oa?.cited_by_count ?? null,
    openalexUrl: oa?.openalex_id ?? null,
    citedAt: oa?.retrieved_at ?? null,
    targeted: (x.selection ?? "").startsWith("targeted"),
    onDemand: x.origin === "on_demand",
    // text source of an on-demand report, shown as a badge ("Source: bioRxiv PDF (auto-extracted)")
    sourceNote:
      x.origin !== "on_demand" ? null
      : pdfServer(x) ? ON_DEMAND.pdfSourceBadge(pdfServer(x)!)
      : x.analysed_version === "published" ? ON_DEMAND.publishedBadge
      : null,
  };
}

// Public and read-only by default (CLAUDE.md section 12, not yet confirmed). No author e-mails here.
export const revalidate = 300; // also revalidated right after a visitor adds a report

export default async function Dashboard() {
  const r = await loadMergedReports();
  return (
    <div className="mx-auto max-w-6xl px-5 py-12">
      <h1 className="text-3xl font-semibold tracking-tight">Ledger</h1>
      {r.state !== "ok" ? (
        <div className="mt-8"><DataState state={r} /></div>
      ) : (
        <>
          <p className="mt-2 max-w-2xl text-ink-2">
            {plural(flagged(r.data).length, "study", "studies")} where the scan of {formatStamp(r.data.meta.generated_at)} or a check
            requested on the site found a listed cell line in the Methods section. Each one is a candidate for human review, not a verdict.
          </p>
          <div className="mt-8">
            <LedgerTable rows={flagged(r.data).map(toRow)} />
          </div>
        </>
      )}
    </div>
  );
}
