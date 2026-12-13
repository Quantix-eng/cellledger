import { BadgeCheck, CircleHelp, Clock, Info } from "lucide-react";
import { CITING } from "@/lib/copy";
import { formatDate, plural } from "@/lib/format";
import type { CitingGroup, CitingPaper, DescendantsEntry, Report } from "@/lib/schemas";
import { CitingFan, LoneNode } from "./CitingFan";
import { look, Shape } from "./citing-shapes";
import { Quote } from "./Quote";

type Props = {
  rep: Report;
  entry: DescendantsEntry | undefined;
  fileState: "ok" | "missing" | "invalid";
  generatedAt?: string;
};

const ORDER: CitingGroup[] = ["same_line", "other_line", "no_listed_line", "not_read"];
const linkOf = (c: CitingPaper) => c.europepmc_url ?? (c.doi ? `https://doi.org/${c.doi}` : c.openalex_id ?? undefined);

function ReviewBadge({ review }: { review: CitingPaper["lines"][number]["review"] }) {
  const Icon = review === "confirmed" ? BadgeCheck : review === "unsure" ? CircleHelp : Clock;
  const tone = review === "confirmed" ? "bg-sev-critical-soft text-sev-critical" : "bg-sev-medium-soft text-sev-medium";
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${tone}`}>
      <Icon aria-hidden className="size-3.5" />
      {CITING.review[review]}
    </span>
  );
}

function Title({ c }: { c: CitingPaper }) {
  const href = linkOf(c);
  const t = c.title ?? "Untitled";
  return href ? <a className="link" href={href}>{t}</a> : <>{t}</>;
}

function Legend({ counts, confirmed }: { counts: Record<CitingGroup, number>; confirmed: number }) {
  return (
    <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-2 text-sm text-ink-2">
      {confirmed > 0 && (
        <li className="flex items-center gap-2">
          <svg viewBox="0 0 24 24" className="size-5 shrink-0" aria-hidden>
            <Shape l={look("same_line", true)} x={12} y={12} s={7} />
          </svg>
          <span>
            {CITING.group.same_line.label}, {CITING.review.confirmed.toLowerCase()}{" "}
            <span className="tnum font-medium text-ink">({confirmed})</span>
          </span>
        </li>
      )}
      {ORDER.filter((g) => g !== "other_line" || counts[g] > 0).map((g) => {
        // The open diamond means "same line, not confirmed yet"; confirmed links have their own entry above.
        const n = g === "same_line" ? counts[g] - confirmed : counts[g];
        if (g === "same_line" && confirmed > 0 && n === 0) return null;
        return (
          <li key={g} className="flex items-center gap-2">
            <svg viewBox="0 0 24 24" className="size-5 shrink-0" aria-hidden>
              <Shape l={look(g, false)} x={12} y={12} s={7} />
            </svg>
            <span>
              {CITING.group[g].label}
              {g === "same_line" && n > 0 && `, ${CITING.review.pending.toLowerCase()}`}{" "}
              <span className="tnum font-medium text-ink">({n})</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function CitingPapers({ rep, entry, fileState, generatedAt }: Props) {
  const year = rep.date?.slice(0, 4) ?? entry?.published_year;
  let body: React.ReactNode;

  if (fileState === "invalid") body = <p className="text-sm text-muted">{CITING.invalid}</p>;
  else if (!entry)
    body = <p className="text-sm text-muted">{rep.origin?.startsWith("on_demand") ? CITING.missingOnDemand : CITING.missing}</p>;
  else if (entry.status !== "ok") body = <p className="text-sm text-muted">{CITING.unavailable}</p>;
  else if (entry.children.length === 0) body = <LoneNode text={CITING.zero(year)} note={CITING.zeroNote} />;
  else {
    const kids = entry.children;
    const counts = Object.fromEntries(ORDER.map((g) => [g, kids.filter((c) => c.group === g).length])) as Record<CitingGroup, number>;
    // Confirmed links first: only human-confirmed cases are put forward.
    const confirmedFirst = (c: CitingPaper) => (c.lines.some((x) => x.review === "confirmed") ? 0 : 1);
    const same = kids
      .filter((c) => c.group === "same_line" || c.group === "other_line")
      .sort((a, b) => confirmedFirst(a) - confirmedFirst(b));
    const read = kids.filter((c) => c.group === "no_listed_line");
    const notRead = kids.filter((c) => c.group === "not_read");
    body = (
      <>
        <p className="text-[15px] text-ink">
          {plural(kids.length, "paper")} indexed in OpenAlex cite this one.{" "}
          {counts.same_line > 0
            ? counts.same_line === 1
              ? "1 of them names the same line in its Methods."
              : `${counts.same_line} of them name the same line in their Methods.`
            : "None of the Methods read names the same line."}
        </p>
        <div className="mt-4 rounded-xl border border-rule bg-paper/60 px-2 pt-2 pb-3">
          <CitingFan items={kids} />
        </div>
        <Legend counts={counts} confirmed={kids.filter((c) => c.lines.some((x) => x.review === "confirmed")).length} />

        {same.length > 0 && (
          <div className="mt-6 space-y-4">
            {same.map((c) => (
              <article key={c.openalex_id ?? c.pmcid} className="rounded-xl border border-rule bg-surface p-4">
                <div className="flex flex-wrap items-center gap-2">
                  {c.lines.map((x) => <ReviewBadge key={x.ac} review={x.review} />)}
                  <span className="text-xs text-muted">{c.year ?? "Year unknown"} · {CITING.group[c.group].short}</span>
                </div>
                <h4 className="mt-2 text-[15px] font-medium leading-snug"><Title c={c} /></h4>
                {c.lines.map((x) =>
                  x.sentence ? (
                    <div key={x.ac} className="mt-3">
                      <p className="mb-1.5 text-xs text-muted">Its Methods name <span className="font-medium text-ink">{x.cell_line}</span>:</p>
                      <Quote sentence={x.sentence} match={x.match ?? undefined} section={x.section ?? undefined} tone={x.review === "confirmed" ? "brand" : "warn"} />
                    </div>
                  ) : null,
                )}
                {c.other_lines.length > 0 && (
                  <p className="mt-2 text-sm text-ink-2">Its Methods name {c.other_lines.join(", ")}, not the line flagged here.</p>
                )}
              </article>
            ))}
          </div>
        )}

        {read.length > 0 && (
          <details className="mt-5 text-sm">
            <summary className="cursor-pointer text-ink-2 hover:text-ink">{CITING.group.no_listed_line.label} ({read.length})</summary>
            <ul className="mt-2 space-y-1.5 pl-4">
              {read.map((c) => (
                <li key={c.openalex_id ?? c.pmcid} className="text-ink-2">
                  <Title c={c} /> <span className="text-muted">· {c.year}{c.reason ? ` · ${c.reason}` : ""}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
        {notRead.length > 0 && (
          <details className="mt-3 text-sm">
            <summary className="cursor-pointer text-ink-2 hover:text-ink">{CITING.group.not_read.label} ({notRead.length})</summary>
            <ul className="mt-2 space-y-1.5 pl-4">
              {notRead.map((c) => (
                <li key={c.openalex_id ?? c.pmcid} className="text-ink-2">
                  <Title c={c} /> <span className="text-muted">· {c.year}{c.reason ? ` · ${c.reason}` : ""}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </>
    );
  }

  return (
    <section aria-labelledby="citing" className="card p-5 sm:p-6">
      <h2 id="citing" className="text-lg font-semibold tracking-tight">{CITING.title}</h2>
      <p className="mt-1 text-sm text-muted">{CITING.intro}</p>
      <div className="mt-5">{body}</div>
      <p className="mt-5 flex gap-2 border-t border-rule pt-3 text-xs text-muted">
        <Info aria-hidden className="mt-px size-3.5 shrink-0" />
        <span>
          {CITING.caveat}
          {/* The source date only describes a report the offline run actually covered. */}
          {generatedAt && entry && <> {CITING.source(formatDate(generatedAt))}</>}
        </span>
      </p>
    </section>
  );
}
