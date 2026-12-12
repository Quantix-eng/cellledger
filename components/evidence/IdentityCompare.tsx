import { ArrowRight } from "lucide-react";
import { IDENTITY } from "@/lib/copy";
import type { Identity } from "@/lib/identity";

// "Originally thought to be X  ->  Shown to be Y", split from the Cellosaurus comment.
// Rendered only when Cellosaurus states what the line really is (`actual`).
export function IdentityCompare({ id, size = "md" }: { id: Identity; size?: "sm" | "md" }) {
  if (!id.actual) return null;
  const big = size === "md";
  return (
    <div
      className={`flex flex-col gap-2 ${big ? "sm:flex-row sm:items-stretch" : "text-sm"} ${id.claimed ? "" : "sm:max-w-sm"}`}
    >
      {id.claimed && (
        <>
          <div className="min-w-0 flex-1 rounded-lg border border-rule bg-surface px-3.5 py-2.5">
            <p className="text-xs text-muted">{IDENTITY.claimed}</p>
            <p className={`mt-0.5 text-ink-2 line-through decoration-muted/60 ${big ? "text-[15px]" : ""}`}>{id.claimed}</p>
          </div>
          <ArrowRight aria-hidden className={`size-4 shrink-0 self-center rotate-90 text-muted ${big ? "sm:rotate-0" : ""}`} />
        </>
      )}
      <div className="min-w-0 flex-1 rounded-lg border border-sev-critical/25 bg-sev-critical-soft px-3.5 py-2.5">
        <p className="text-xs text-sev-critical">{IDENTITY.actual} ({IDENTITY.source})</p>
        <p className={`mt-0.5 font-semibold text-ink ${big ? "text-[15px]" : ""}`}>{id.actual}</p>
        {id.viaParent && <p className="mt-0.5 text-xs text-muted">{IDENTITY.viaParent(id.viaParent)}</p>}
      </div>
    </div>
  );
}
