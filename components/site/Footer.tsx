import Link from "next/link";
import { APP_NAME, REPO_URL, SOURCES } from "@/lib/copy";

export function Footer() {
  return (
    <footer className="mt-24 border-t border-rule">
      <div className="mx-auto grid max-w-6xl gap-8 px-5 py-10 text-sm text-ink-2 sm:grid-cols-3">
        <div>
          <p className="font-serif text-base text-ink">{APP_NAME}</p>
          <p className="mt-2 text-muted">An open tool built for the BlindSpot Hackathon 2026.</p>
          <p className="mt-2">
            <a className="link" href={REPO_URL}>Source code</a>
            {" · "}
            <Link className="link" href="/methodology#ai">AI tools used</Link>
          </p>
        </div>
        <div className="sm:col-span-2">
          <p className="eyebrow">Sources</p>
          <ul className="mt-2 space-y-1.5">
            <li>
              <a className="link" href={SOURCES.iclac.url}>ICLAC Register of Misidentified Cell Lines</a>, version 14.
              Capes-Davis A et al., Int J Cancer 2010;127(1):1–8.
            </li>
            <li>
              <a className="link" href={SOURCES.cellosaurus.url}>Cellosaurus</a> 57.0, CC BY 4.0. Extract with changes
              (filtered and restructured).
            </li>
            <li>
              Preprints and full text from <a className="link" href={SOURCES.europepmc.url}>Europe PMC</a>
              {" "}(bioRxiv, medRxiv). Citation counts from <a className="link" href={SOURCES.openalex.url}>OpenAlex</a>.
            </li>
          </ul>
        </div>
      </div>
    </footer>
  );
}
