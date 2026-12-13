import { ChevronRight } from "lucide-react";
import { SOURCES_TOGGLE } from "@/lib/copy";

/** Discreet "Sources & method ▸" disclosure for traceability notes (sources, versions, dates, queries).
 *  Native <details>: works without JavaScript, keyboard and screen readers included. Caveats that qualify a
 *  number on screen (mentions vs uses, OpenAlex attention, STR) must NOT go in here: they stay visible. */
export function SourcesNote({ children, className = "mt-3" }: { children: React.ReactNode; className?: string }) {
  return (
    <details className={`group text-base ${className}`}>
      <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-muted hover:text-ink [&::-webkit-details-marker]:hidden">
        {SOURCES_TOGGLE}
        <ChevronRight aria-hidden className="size-4 transition-transform group-open:rotate-90" />
      </summary>
      <div className="mt-2 space-y-2 text-sm leading-relaxed text-muted">{children}</div>
    </details>
  );
}
