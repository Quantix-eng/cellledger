import { LogOut } from "lucide-react";
import type { Metadata } from "next";
import { AdminDashboard, type AdminRow } from "@/components/admin/AdminDashboard";
import { lineNames } from "@/components/ledger/LedgerRow";
import { DataState } from "@/components/ui/DataState";
import { requireAdmin } from "@/lib/auth/dal";
import { allContacts, storeKind, type ContactRecord } from "@/lib/contacts/store";
import { ADMIN, sourceLabel } from "@/lib/copy";
import { cleanTitle, formatStamp } from "@/lib/format";
import { mailConfig } from "@/lib/mail/resend";
import { flagged, loadReports } from "@/lib/reports";
import { logout } from "./actions";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

// Dynamic (reads the session cookie and the contact store). Shows the same detected studies as
// /dashboard, with less detail, split by contact status.
export default async function Admin() {
  await requireAdmin();
  const r = loadReports();
  let contacts: Record<string, ContactRecord> = {};
  let storeError: string | null = null;
  try {
    contacts = await allContacts();
  } catch (e) {
    storeError = e instanceof Error ? e.message : ADMIN.errors.store;
  }
  const cfg = mailConfig();
  const kind = storeKind();
  const notices = [
    !cfg.enabled ? ADMIN.mode.off : cfg.live ? ADMIN.mode.live : ADMIN.mode.test,
    cfg.enabled && !cfg.ready ? ADMIN.errors.mailConfig : null,
    ADMIN.store[kind],
    storeError,
  ].filter((x): x is string => Boolean(x));

  const rows: AdminRow[] =
    r.state === "ok"
      ? flagged(r.data).map((x) => ({
          id: x.id,
          title: cleanTitle(x.title),
          source: sourceLabel(x.server),
          date: x.date ?? null,
          doi: x.doi?.toLowerCase() ?? null,
          severity: x.severity,
          lines: lineNames(x),
          contact: contacts[x.id] ?? null,
        }))
      : [];

  return (
    <div className="mx-auto max-w-6xl px-5 py-12">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">{ADMIN.title}</h1>
          <p className="mt-2 max-w-2xl text-ink-2">{ADMIN.intro}</p>
          {r.state === "ok" && <p className="mt-1 text-[15px] text-muted">Scan of {formatStamp(r.data.meta.generated_at)}</p>}
        </div>
        <form action={logout}>
          <button type="submit" className="btn">
            <LogOut aria-hidden className="size-4" />
            {ADMIN.logout}
          </button>
        </form>
      </div>
      <ul className="mt-6 space-y-2">
        {notices.map((n) => (
          <li key={n} role="status" className={`rounded-lg border px-3 py-2 text-[15px] ${n === ADMIN.mode.live ? "border-sev-critical/20 bg-sev-critical-soft text-sev-critical" : "border-brand/20 bg-brand-soft text-brand-strong"}`}>
            {n}
          </li>
        ))}
      </ul>
      <div className="mt-8">
        {r.state !== "ok" ? (
          <DataState state={r} />
        ) : (
          <AdminDashboard rows={rows} canSend={cfg.ready && !storeError && kind !== "none"} />
        )}
      </div>
    </div>
  );
}
