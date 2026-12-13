import { CITATION_EXPOSURE, OPENALEX_LABEL, SOURCES } from "@/lib/copy";
import { formatDate, plural } from "@/lib/format";
import type { Report } from "@/lib/schemas";

type OpenAlex = Report["openalex"];

/** One fact of the report sidebar: OpenAlex cited_by_count of the paper, with its honesty label and date. */
export function CitationExposure({ oa }: { oa: OpenAlex }) {
  const ok = oa?.status === "ok" && oa.cited_by_count != null;
  return (
    <div>
      <dt className="text-xs text-muted">
        <a className="hover:text-ink" href={SOURCES.openalex.url}>{CITATION_EXPOSURE.title}</a>
      </dt>
      <dd className="mt-0.5 text-sm text-ink">
        {ok ? (
          <>
            Cited by{" "}
            {oa.openalex_id ? (
              <a className="link" href={oa.openalex_id}>{plural(oa.cited_by_count!, "paper")}</a>
            ) : (
              plural(oa.cited_by_count!, "paper")
            )}
            <span className="block text-sm text-muted">
              {OPENALEX_LABEL}{oa.retrieved_at && `. As of ${formatDate(oa.retrieved_at)}`}.
            </span>
          </>
        ) : (
          <span className="text-muted">
            {CITATION_EXPOSURE.status[oa?.status ?? "missing"] ?? CITATION_EXPOSURE.status.unavailable}.
          </span>
        )}
      </dd>
    </div>
  );
}

/** Same fact as one sentence, for the verdict block at the top of a report (visible first on mobile too). */
export function CitationExposureLine({ oa, className = "" }: { oa: OpenAlex; className?: string }) {
  const ok = oa?.status === "ok" && oa.cited_by_count != null;
  return (
    <p className={`text-sm text-muted ${className}`}>
      <a className="hover:text-ink" href={SOURCES.openalex.url}>{CITATION_EXPOSURE.title}</a>:{" "}
      {ok ? (
        <>
          <span className="text-ink">
            Cited by{" "}
            {oa.openalex_id ? (
              <a className="link" href={oa.openalex_id}>{plural(oa.cited_by_count!, "paper")}</a>
            ) : (
              plural(oa.cited_by_count!, "paper")
            )}
          </span>{" "}
          ({OPENALEX_LABEL}).
        </>
      ) : (
        <>{CITATION_EXPOSURE.status[oa?.status ?? "missing"] ?? CITATION_EXPOSURE.status.unavailable}.</>
      )}
    </p>
  );
}
