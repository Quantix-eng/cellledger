import Link from "next/link";
import { STATUS } from "@/lib/copy";
import { cleanTitle, formatDate } from "@/lib/format";
import type { Report } from "@/lib/schemas";
import { SeverityMark } from "./SeverityMark";

export function lineNames(r: Report) {
  const counted = r.findings.filter((f) => f.severity !== "info").map((f) => f.cell_line);
  return [...new Set(counted)];
}

// One row of the ledger: date, severity, cell lines, title. Status is "Detected" until a
// reviewed e-mail has actually been sent; the scan output carries no "contacted" field yet.
export function LedgerRow({ report }: { report: Report }) {
  const names = lineNames(report);
  return (
    <li className="border-b border-rule">
      <Link
        href={`/report/${encodeURIComponent(report.id)}`}
        className="group grid gap-x-6 gap-y-1 py-4 sm:grid-cols-[7.5rem_7rem_1fr_auto] sm:items-baseline"
      >
        <span className="font-mono text-xs text-muted">{formatDate(report.date)}</span>
        <span><SeverityMark severity={report.severity} /></span>
        <span className="min-w-0">
          <span className="block font-mono text-[13px] text-ink">{names.join(", ") || "—"}</span>
          <span className="mt-0.5 block truncate font-serif text-[17px] text-ink-2 group-hover:text-ink">
            {cleanTitle(report.title)}
          </span>
          <span className="block text-xs text-muted">{report.server ?? "Preprint"}</span>
        </span>
        <span className="text-sm text-muted">
          {STATUS.detected}
          <span aria-hidden className="ml-3 inline-block transition-transform group-hover:translate-x-0.5">→</span>
        </span>
      </Link>
    </li>
  );
}
