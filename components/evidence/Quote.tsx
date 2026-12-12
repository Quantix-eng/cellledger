// The exact sentence from Methods, with the matched name highlighted at the offsets given by the scan.
export function Quote({ sentence, match, section }: { sentence: string; match?: [number, number]; section?: string }) {
  const [a, b] = match ?? [0, 0];
  const valid = match && a >= 0 && b > a && b <= sentence.length;
  return (
    <figure className="rounded-r-lg border-l-[3px] border-brand bg-brand-soft/50 py-2.5 pr-3 pl-4">
      <blockquote className="text-[15.5px] leading-relaxed text-ink">
        “
        {valid ? (
          <>
            {sentence.slice(0, a)}
            <mark className="rounded bg-brand/15 px-1 font-medium text-brand-strong">{sentence.slice(a, b)}</mark>
            {sentence.slice(b)}
          </>
        ) : (
          sentence
        )}
        ”
      </blockquote>
      {section && <figcaption className="mt-1.5 text-xs text-muted">Methods, section “{section}”</figcaption>}
    </figure>
  );
}
