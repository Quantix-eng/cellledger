import { ArrowDown, BadgeCheck, FlaskConical, ScanSearch, ShieldCheck, Users } from "lucide-react";
import Link from "next/link";
import { CensusCard } from "@/components/charts/CensusCard";
import { TrendCard } from "@/components/charts/TrendCard";
import { CheckForm, type IndexEntry } from "@/components/check/CheckForm";
import { LedgerRow } from "@/components/ledger/LedgerRow";
import { DotWave } from "@/components/site/DotWave";
import { HeroSearch } from "@/components/site/HeroSearch";
import { DataState } from "@/components/ui/DataState";
import { contactedIds } from "@/lib/contacts/public";
import { APP_NAME, DRAFT_ONLY_NOTE, SUBTITLE } from "@/lib/copy";
import { demoCases } from "@/lib/demos";
import { formatStamp, plural } from "@/lib/format";
import { loadMergedReports } from "@/lib/audits/merged";
import { loadCensus, loadTrend } from "@/lib/extras";
import { flagged, latestFlagged } from "@/lib/reports";
import type { ReportsFile } from "@/lib/schemas";

const CARDS = [
  {
    icon: ScanSearch,
    title: "How it works",
    body: "Reads only the Methods section and matches each cell line name against ICLAC v14 and Cellosaurus. Every flag quotes the exact sentence.",
  },
  {
    icon: Users,
    title: "Who it's for",
    body: "Reviewers and editors checking a manuscript, lab staff before ordering a line, and anyone following the literature.",
  },
  {
    icon: BadgeCheck,
    title: "Validity",
    body: "Each flag is a candidate for human review, not a verdict. Measured on papers labelled by hand: 48 of 52 detections were real uses (92%, 95% interval 82–97%); 35 of 38 on our first sample. One labeller, small samples, recall not fully measured.",
    href: "/methodology",
  },
];

/** "306 of 350 papers fetched" (held-out papers only: tuning papers are never published), or the older total. */
function scanned(data: ReportsFile) {
  const by = data.meta.scan.papers_by_dataset_type_status;
  if (by) {
    const held = Object.entries(by).filter(([k]) => k.startsWith("heldout|"));
    const all = held.reduce((a, [, n]) => a + n, 0);
    const ok = held.filter(([k]) => k.endsWith("|ok")).reduce((a, [, n]) => a + n, 0);
    return `${ok.toLocaleString("en-US")} of ${plural(all, "paper")} fetched`;
  }
  const n = data.meta.scan.papers_cached;
  return n == null ? null : plural(n, "paper");
}

// Re-rendered at most every 5 minutes (and right after an e-mail is sent) so the "Contacted"
// status follows the contact store. Everything else still comes from public/reports.json.
export const revalidate = 300; // also revalidated right after a visitor adds a report (lib/audits/service.ts)

export default async function Home() {
  const contacted = await contactedIds();
  const r = await loadMergedReports();
  const data = r.state === "ok" ? r.data : null;

  const index: IndexEntry[] =
    data?.reports.map((x) => ({
      id: x.id,
      doi: x.doi?.toLowerCase() ?? null,
      pmid: x.pmid ?? null,
      pmcid: x.pmcid?.toUpperCase() ?? null,
      ppr: x.europepmc_id?.toUpperCase() ?? null,
    })) ?? [];
  const demos = data ? demoCases(data) : [];
  const latest = data ? latestFlagged(data, 3) : [];
  const total = data ? flagged(data).length : 0;

  return (
    <>
      {/* 1. The main use: check one preprint */}
      <HeroSearch
        id="check"
        background={<DotWave className="absolute inset-0 h-full w-full" />}
        heading={
          <>
            <h1 className="bg-gradient-to-r from-[#24346f] via-brand to-brand-2 bg-clip-text pb-1 text-5xl font-semibold tracking-tight text-transparent sm:text-6xl">
              {APP_NAME}
            </h1>
            <p className="mt-2 text-base font-medium tracking-wide text-muted">{SUBTITLE}</p>
            <p className="mt-3 text-lg text-ink-2 sm:text-xl">Does this paper or preprint use a misidentified cell line?</p>
          </>
        }
        bar={<CheckForm index={index} scanLabel={data ? formatStamp(data.meta.generated_at) : null} />}
        below={
          <>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Link href="/cell-line-check" className="btn">
                <FlaskConical aria-hidden className="size-4 text-brand" />
                Check by cell line
              </Link>
            </div>

            {demos.length > 0 && (
              <div id="examples" className="mt-5 flex flex-wrap items-center justify-center gap-2 text-base text-muted">
                <span>Examples:</span>
                {demos.map((d) => (
                  <Link
                    key={d.key}
                    href={`/report/${encodeURIComponent(d.id)}`}
                    title={d.hint}
                    className="rounded-md border border-rule-strong bg-surface px-2.5 py-1 text-sm text-ink-2 transition-colors hover:border-brand/50 hover:text-brand-strong"
                  >
                    {d.label}
                  </Link>
                ))}
              </div>
            )}
          </>
        }
        overlay={
          <a
            href="#about"
            className="absolute bottom-8 left-1/2 inline-flex -translate-x-1/2 items-center gap-1.5 text-[15px] text-muted hover:text-ink"
          >
            <ArrowDown aria-hidden className="size-3.5 motion-safe:animate-bounce" />
            Scroll
          </a>
        }
      />

      {/* 2. What it does, for whom, how far to trust it */}
      <section id="about" aria-label="About" className="mx-auto max-w-6xl scroll-mt-24 px-5 pt-8">
        <ul className="grid gap-5 sm:grid-cols-3">
          {CARDS.map(({ icon: Icon, title, body, href }) => (
            <li key={title} className="card p-6">
              <span aria-hidden className="grid size-10 place-items-center rounded-lg bg-brand-soft text-brand">
                <Icon className="size-5" />
              </span>
              <h2 className="mt-4 text-[18px] font-semibold">{title}</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-ink-2">
                {body}
                {href && (
                  <>
                    {" "}
                    <Link href={href} className="link">Read the limits</Link>
                  </>
                )}
              </p>
            </li>
          ))}
        </ul>
      </section>

      {/* 3. The ledger */}
      <section aria-labelledby="latest-h" className="mx-auto mt-16 max-w-6xl scroll-mt-20 px-5" id="latest">
        <p className="text-[15px] font-medium text-brand-strong">After the headlines</p>
        <div className="mt-2 space-y-6">
          <CensusCard state={loadCensus()} />
          <TrendCard state={loadTrend()} />
        </div>
        <div className="mt-12 flex flex-wrap items-baseline justify-between gap-2">
          <h2 id="latest-h" className="text-2xl font-semibold tracking-tight">{"Latest Flagged Open-Access Papers (Journals & Preprints)"}</h2>
          {data && <p className="text-[15px] text-muted">Last scan {formatStamp(data.meta.generated_at)}</p>}
        </div>
        <p className="mt-2 text-sm text-ink-2">{DRAFT_ONLY_NOTE}</p>
        <div className="mt-4">
          {r.state !== "ok" ? (
            <DataState state={r} />
          ) : latest.length === 0 ? (
            <p className="card px-5 py-6 text-sm text-ink-2">The last scan flagged no paper.</p>
          ) : (
            <>
              <ul className="card divide-y divide-rule">{latest.map((x) => <LedgerRow key={x.id} report={x} contacted={contacted.has(x.id)} />)}</ul>
              <p className="mt-4 text-center text-sm">
                <Link href="/dashboard" className="text-ink-2 hover:text-brand-strong">
                  … view all {plural(total, "flagged preprint")}
                </Link>
              </p>
            </>
          )}
        </div>
      </section>

      {/* 4. Method, limits, AI disclosure: short, sourced, linked */}
      <section aria-labelledby="method" className="mx-auto mt-16 max-w-6xl px-5">
        <div className="card p-6">
          <h2 id="method" className="flex items-center gap-2 text-[18px] font-semibold">
            <ShieldCheck aria-hidden className="size-5 text-brand" />
            Method, limits and AI disclosure
          </h2>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-ink-2 marker:text-rule-strong">
            {data && (
              <li>
                Reference list of {data.meta.database.counts.entries.toLocaleString("en-US")} cell lines: ICLAC
                register v14 (Tables 1 and 2) and Cellosaurus 57.0 flags.
              </li>
            )}
            <li>Only the Methods section is read. A name match is not proof that the cells were the misidentified stock.</li>
            {data && (
              <li>
                Offline scan of open-access journal articles and bioRxiv/medRxiv preprints from Europe
                PMC{scanned(data) && <>: Methods section read in {scanned(data)}</>}, not real time.
              </li>
            )}
            <li>Built with Claude Code, Gemini, Perplexity and ElevenLabs (video voice-over). No AI model decides a flag.</li>
          </ul>
          <Link href="/methodology" className="link mt-4 inline-block text-sm">Full method and sources</Link>
        </div>
      </section>
    </>
  );
}
