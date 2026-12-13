import { EVIDENCE_TYPE } from "@/lib/copy";

// The exact sentence from Methods, with the matched name highlighted at the offsets given by the scan.
// The caption says where it is and why the name was read as a cell line.
export function Quote({
  sentence,
  match,
  section,
  evidenceType,
  tone = "brand",
}: {
  sentence: string;
  match?: [number, number];
  section?: string;
  evidenceType?: string | null;
  tone?: "brand" | "warn";
}) {
  const [a, b] = match ?? [0, 0];
  const valid = match && a >= 0 && b > a && b <= sentence.length;
  const why = evidenceType ? EVIDENCE_TYPE[evidenceType] : undefined;
  const frame = tone === "warn" ? "border-sev-medium bg-surface" : "border-brand bg-brand-soft/50";
  return (
    <figure className={`rounded-r-lg border-l-[3px] py-2.5 pr-3 pl-4 ${frame}`}>
      <blockquote className="text-[17px] leading-relaxed text-ink">
        “
        {valid ? (
          <>
            {sentence.slice(0, a)}
            <mark className="rounded bg-brand/15 px-1 font-semibold text-brand-strong">{sentence.slice(a, b)}</mark>
            {sentence.slice(b)}
          </>
        ) : (
          sentence
        )}
        ”
      </blockquote>
      {(section || why) && (
        <figcaption className="mt-1.5 text-sm text-muted">
          {section && <>{section.replace(/\s*>\s*/g, " › ")}</>}
          {section && why && " · "}
          {why && <>Read as a cell line: {why}</>}
        </figcaption>
      )}
    </figure>
  );
}
