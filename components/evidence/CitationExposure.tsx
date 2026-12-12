import { CITATION_EXPOSURE, OPENALEX_LABEL, SOURCES } from "@/lib/copy";
import { formatDate, plural } from "@/lib/format";
import type { Report } from "@/lib/schemas";

type OpenAlex = Report["openalex"];

/** One line of the report summary: OpenAlex cited_by_count of the paper, with its honesty label and date. */
export function CitationExposure({ oa }: { oa: OpenAlex }) {
  const ok = oa?.status === "ok" && oa.cited_by_count != null;
  return (
    <div className="sm:col-span-2">
      <dt className="inline text-muted">
        <a className="hover:text-ink" href={SOURCES.openalex.url}>{CITATION_EXPOSURE.title}</a>:{" "}
      </dt>
      <dd className="inline">
        {ok ? (
          <>
            Cited by{" "}
            {oa.openalex_id ? (
              <a className="link" href={oa.openalex_id}>{plural(oa.cited_by_count!, "paper")}</a>
            ) : (
              plural(oa.cited_by_count!, "paper")
            )}{" "}
            <span className="text-muted">({OPENALEX_LABEL}).</span>
            {oa.retrieved_at && <span className="text-muted"> As of {formatDate(oa.retrieved_at)}.</span>}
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
