import type { Severity, Tier } from "@/lib/schemas";
import { SEVERITY, TIER } from "@/lib/copy";

// Each level has its own shape, so it reads without colour (CLAUDE.md 11.2).
const COLOR: Record<Severity, string> = {
  critical: "text-sev-critical bg-sev-critical-soft border-sev-critical/15",
  high: "text-sev-high bg-sev-high-soft border-sev-high/35",
  medium: "text-sev-medium bg-sev-medium-soft border-sev-medium/35",
  low: "text-sev-low bg-sev-low-soft border-sev-low/15",
  info: "text-sev-info bg-sev-info-soft border-sev-info/15",
  none: "text-sev-none bg-sev-none-soft border-sev-none/15",
};

// The diamond (high) and the triangle (medium) cover less of their box than the square, so they are
// drawn larger: 13 px against 10 px, readable at a glance in a dense list.
function Shape({ severity }: { severity: Severity }) {
  const size = severity === "high" || severity === "medium" ? 13 : 10;
  const common = { width: size, height: size, viewBox: "0 0 10 10", "aria-hidden": true, className: "shrink-0" } as const;
  switch (severity) {
    case "critical":
      return <svg {...common}><rect x="0.5" y="0.5" width="9" height="9" fill="currentColor" /></svg>;
    case "high":
      return <svg {...common}><path d="M5 0 L10 5 L5 10 L0 5 Z" fill="currentColor" /></svg>;
    case "medium":
      return <svg {...common}><path d="M5 0.5 L9.7 9.5 L0.3 9.5 Z" fill="currentColor" /></svg>;
    case "low":
      return <svg {...common}><circle cx="5" cy="5" r="4" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>;
    case "info":
      return <svg {...common}><path d="M1 5 H9" stroke="currentColor" strokeWidth="1.6" /></svg>;
    case "none":
      return <svg {...common}><path d="M1 5.2 L4 8 L9 2" fill="none" stroke="currentColor" strokeWidth="1.6" /></svg>;
  }
}

export function SeverityMark({ severity, label }: { severity: Severity; label?: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium ${COLOR[severity]}`}
    >
      <Shape severity={severity} />
      <span>{label ?? SEVERITY[severity]}</span>
    </span>
  );
}

export const TIER_SEVERITY: Record<Tier, Severity> = {
  CRITICAL_NO_STOCK: "critical",
  ACTIONABLE_REPLACEMENT: "medium",
  CELLOSAURUS_CONTAMINATED: "low",
  NON_VERIFIABLE: "medium",
};

export function TierMark({ tier }: { tier: Tier }) {
  return <SeverityMark severity={TIER_SEVERITY[tier]} label={TIER[tier].short} />;
}
