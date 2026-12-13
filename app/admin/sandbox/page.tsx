import { FlaskConical } from "lucide-react";
import type { Metadata } from "next";
import { AdminDashboard, type AdminRow, type SandboxKit } from "@/components/admin/AdminDashboard";
import { SandboxFrame } from "@/components/admin/SandboxFrame";
import { lineNames } from "@/components/ledger/LedgerRow";
import { DataState } from "@/components/ui/DataState";
import { toEmailReport } from "@/lib/contacts/email-input";
import { ADMIN, SANDBOX, sourceLabel } from "@/lib/copy";
import { cleanTitle, formatStamp } from "@/lib/format";
import { mailConfig, siteUrl } from "@/lib/mail/resend";
import { flagged, loadReports } from "@/lib/reports";

export const metadata: Metadata = { title: "Admin sandbox", robots: { index: false } };

// The admin dashboard without a session, for demos and judges. Same studies as /admin (the
// public scan), but isolated: it never reads the contact store (no real status, no address) and
// every action is simulated in the browser. proxy.ts lets this path through without a cookie.
export default function AdminSandbox() {
  const r = loadReports();
  const reports = r.state === "ok" ? flagged(r.data) : [];
  const rows: AdminRow[] = reports.map((x) => ({
    id: x.id,
    title: cleanTitle(x.title),
    source: sourceLabel(x.server),
    date: x.date ?? null,
    doi: x.doi?.toLowerCase() ?? null,
    severity: x.severity,
    lines: lineNames(x),
    contact: null,
  }));
  const kit: SandboxKit = {
    emails: Object.fromEntries(reports.map((x) => [x.id, toEmailReport(x)])),
    siteUrl: siteUrl(),
    signature: mailConfig().signature,
  };

  return (
    <>
      <SandboxFrame />
      <div className="mx-auto max-w-6xl px-5 pt-12 pb-32">
        <div>
          <h1 className="flex flex-wrap items-center gap-3 text-3xl font-semibold tracking-tight">
            {ADMIN.title}
            <span className="sandbox-gradient inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold tracking-wide text-white uppercase">
              <FlaskConical aria-hidden className="size-3.5" />
              {SANDBOX.badge}
            </span>
          </h1>
          <p className="mt-2 max-w-2xl text-ink-2">{ADMIN.intro}</p>
          {r.state === "ok" && <p className="mt-1 text-[13px] text-muted">Scan of {formatStamp(r.data.meta.generated_at)}</p>}
        </div>
        <p role="note" className="mt-6 rounded-lg border border-brand/20 bg-brand-soft px-3 py-2 text-[13px] text-brand-strong">
          {SANDBOX.intro}
        </p>
        <div className="mt-8">
          {r.state !== "ok" ? <DataState state={r} /> : <AdminDashboard rows={rows} canSend sandbox={kit} />}
        </div>
      </div>
    </>
  );
}
