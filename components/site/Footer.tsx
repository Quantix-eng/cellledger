import Link from "next/link";
import { AI_DISCLOSURE, APP_NAME, DATA_ATTRIBUTION, REPO_URL, SOURCES } from "@/lib/copy";

// Sources are linked here on every page; full citations are on /methodology.
export function Footer() {
  const links: [string, string][] = [
    ["Source code", REPO_URL],
    ["Method & limits", "/methodology"],
    ["ICLAC v14", SOURCES.iclac.url],
    ["Cellosaurus 57.0 (CC BY 4.0)", SOURCES.cellosaurus.url],
    ["Europe PMC", SOURCES.europepmc.url],
    ["OpenAlex", SOURCES.openalex.url],
  ];
  return (
    <footer className="mx-auto mt-24 max-w-6xl px-5">
      <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 border-t border-rule py-8 text-[15px] text-muted">
        <span>{APP_NAME} · BlindSpot Hackathon 2026</span>
        {links.map(([label, href]) => (
          <span key={label} className="flex items-center gap-2">
            <span aria-hidden>·</span>
            {href.startsWith("/") ? (
              <Link href={href} className="hover:text-ink">{label}</Link>
            ) : (
              <a href={href} className="hover:text-ink">{label}</a>
            )}
          </span>
        ))}
      </div>
      {/* Licence attribution required by Cellosaurus (CC BY 4.0) and ICLAC (CC BY-NC-ND 4.0). */}
      <p className="pb-3 text-center text-[14px] leading-relaxed text-muted">{DATA_ATTRIBUTION}</p>
      <p className="pb-8 text-center text-[14px] leading-relaxed text-muted">{AI_DISCLOSURE} Code: MIT licence.</p>
    </footer>
  );
}
