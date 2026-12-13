import { ChevronRight } from "lucide-react";
import { SOURCES_TOGGLE } from "@/lib/copy";

/** Discreet "Sources & method ▸" disclosure for traceability notes (sources, versions, dates, queries).
 *  Native <details>: works without JavaScript, keyboard and screen readers included. Caveats that qualify a
 *  number on screen (mentions vs uses, OpenAlex attention, STR) must NOT go in here: they stay visible. */
export function SourcesNote({ children, className = "mt-3" }: { children: React.ReactNode; className?: string }) {
  return (
    <details className={`group text-sm ${className}`}>
      <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-muted hover:text-ink [&::-webkit-details-marker]:hidden">
        {SOURCES_TOGGLE}
        <ChevronRight aria-hidden className="size-3.5 transition-transform group-open:rotate-90" />
      </summary>
      <div className="mt-2 space-y-1.5 text-xs leading-relaxed text-muted">{children}</div>
    </details>
  );
}
