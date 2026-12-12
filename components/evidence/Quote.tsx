// The exact sentence from Methods, with the matched name highlighted at the offsets given by the scan.
export function Quote({ sentence, match, section }: { sentence: string; match?: [number, number]; section?: string }) {
  const [a, b] = match ?? [0, 0];
  const valid = match && a >= 0 && b > a && b <= sentence.length;
  return (
    <figure className="border-l-2 border-ink pl-4">
      <blockquote className="font-serif text-[17px] leading-relaxed text-ink">
        “
        {valid ? (
          <>
            {sentence.slice(0, a)}
            <mark className="rounded-sm bg-mark px-0.5 text-ink">{sentence.slice(a, b)}</mark>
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
