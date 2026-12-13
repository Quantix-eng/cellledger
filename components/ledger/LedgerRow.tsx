import { FileText } from "lucide-react";
import Link from "next/link";
import { ON_DEMAND, pdfServer, STATUS, sourceLabel } from "@/lib/copy";
import { cleanTitle, formatDate } from "@/lib/format";
import type { Report } from "@/lib/schemas";
import { SeverityMark } from "./SeverityMark";

export function lineNames(r: Report) {
  const counted = r.findings.filter((f) => f.severity !== "info").map((f) => f.cell_line);
  return [...new Set(counted)];
}

// One row of the ledger. Status is "Detected" until a reviewed e-mail has actually been sent
// (recorded in the contact store, see lib/contacts/public.ts).
export function LedgerRow({ report, contacted = false }: { report: Report; contacted?: boolean }) {
  const names = lineNames(report);
  const href = `/report/${encodeURIComponent(report.id)}`;
  return (
    <li className="flex items-center gap-3 px-4 py-4 sm:gap-4 sm:px-5">
      <span aria-hidden className="hidden size-10 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand sm:grid">
        <FileText className="size-[18px]" />
      </span>
      <div className="min-w-0 flex-1">
        <Link href={href} className="block truncate text-[17px] font-medium text-ink hover:text-brand-strong">
          {cleanTitle(report.title)}
        </Link>
        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted">
          <span className="rounded-md border border-rule bg-paper px-1.5 py-0.5 font-mono">{sourceLabel(report.server)}</span>
          <SeverityMark severity={report.severity} />
          {names.length > 0 && <span className="font-mono text-ink-2">{names.join(", ")}</span>}
          <span className="tnum">{formatDate(report.date)}</span>
          <span>· {contacted ? STATUS.contacted : STATUS.detected}</span>
          {report.origin === "on_demand" && (
            <span title={ON_DEMAND.publicNotice} className="rounded-md border border-brand/30 bg-brand-soft px-1.5 py-0.5 text-brand-strong">{ON_DEMAND.badge}</span>
          )}
          {report.origin === "on_demand" && pdfServer(report) && (
            <span className="rounded-md border border-rule bg-paper px-1.5 py-0.5">{ON_DEMAND.pdfSourceBadge(pdfServer(report)!)}</span>
          )}
          {report.origin === "on_demand" && report.analysed_version === "published" && (
            <span className="rounded-md border border-rule bg-paper px-1.5 py-0.5">{ON_DEMAND.publishedBadge}</span>
          )}
        </div>
      </div>
      <Link href={href} className="btn shrink-0 px-3 sm:px-4">View report</Link>
    </li>
  );
}
