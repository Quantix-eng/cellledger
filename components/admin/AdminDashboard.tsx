"use client";

import { FileText, Mail, Search, Undo2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { restore } from "@/app/admin/actions";
import { SeverityMark } from "@/components/ledger/SeverityMark";
import type { ContactRecord } from "@/lib/contacts/store";
import { ADMIN, DISMISS_REASONS, SEVERITY } from "@/lib/copy";
import { formatDate } from "@/lib/format";
import { SEVERITIES, type Severity } from "@/lib/schemas";
import { DismissControl } from "./DismissControl";
import { LookupAll, type LookupState } from "./LookupAll";
import { SendEmailDialog } from "./SendEmailDialog";

export type AdminRow = {
  id: string;
  title: string;
  source: string;
  date: string | null;
  doi: string | null;
  severity: Severity;
  lines: string[];
  contact: ContactRecord | null;
};

type Tab = "todo" | "sent" | "dismissed";
const TABS: Tab[] = ["todo", "sent", "dismissed"];
const FILTERABLE = SEVERITIES.filter((s) => s !== "none" && s !== "info").reverse();

const tabOf = (r: AdminRow): Tab =>
  r.contact?.status === "sent" ? "sent" : r.contact?.status === "dismissed" ? "dismissed" : "todo";

const field = "rounded-lg border border-rule-strong bg-surface py-2 text-sm text-ink focus:border-brand/50 focus:outline-none";

export function AdminDashboard({ rows, canSend }: { rows: AdminRow[]; canSend: boolean }) {
  const [tab, setTab] = useState<Tab>("todo");
  const [q, setQ] = useState("");
  const [sev, setSev] = useState<string>("all");
  const [sending, setSending] = useState<AdminRow | null>(null);
  const [lookups, setLookups] = useState<Record<string, LookupState>>({});

  const counts = useMemo(() => {
    const c: Record<Tab, number> = { todo: 0, sent: 0, dismissed: 0 };
    for (const r of rows) c[tabOf(r)] += 1;
    return c;
  }, [rows]);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows
      .filter((r) => tabOf(r) === tab)
      .filter((r) => sev === "all" || r.severity === sev)
      .filter((r) => !needle || [r.title, r.doi ?? "", ...r.lines].some((s) => s.toLowerCase().includes(needle)))
      .sort((a, b) =>
        tab === "todo"
          ? (b.date ?? "").localeCompare(a.date ?? "") || SEVERITIES.indexOf(b.severity) - SEVERITIES.indexOf(a.severity)
          : (b.contact?.at ?? "").localeCompare(a.contact?.at ?? ""),
      );
  }, [rows, tab, q, sev]);

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div role="tablist" aria-label="Contact status" className="flex gap-1 rounded-xl border border-rule bg-surface p-1">
          {TABS.map((t) => (
            <button
              key={t}
              role="tab"
              type="button"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={`rounded-lg px-3.5 py-1.5 text-sm transition-colors ${tab === t ? "bg-brand-soft font-medium text-brand-strong" : "text-ink-2 hover:text-ink"}`}
            >
              {ADMIN.tabs[t]} <span className="tnum text-muted">({counts[t]})</span>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="relative">
            <span className="sr-only">{ADMIN.search}</span>
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={ADMIN.search} className={`${field} w-64 pr-3 pl-8`} />
          </label>
          <label>
            <span className="sr-only">{ADMIN.severity}</span>
            <select value={sev} onChange={(e) => setSev(e.target.value)} className={`${field} pl-3`}>
              <option value="all">{ADMIN.anySeverity}</option>
              {FILTERABLE.map((s) => <option key={s} value={s}>{SEVERITY[s]}</option>)}
            </select>
          </label>
        </div>
      </div>

      {tab === "todo" && (
        <LookupAll ids={shown.map((r) => r.id)} onResult={(id, s) => setLookups((m) => ({ ...m, [id]: s }))} />
      )}

      {shown.length === 0 ? (
        <p className="card mt-4 px-5 py-6 text-sm text-ink-2">{ADMIN.empty[tab]}</p>
      ) : (
        <ul className="card mt-4 divide-y divide-rule">
          {shown.map((r) => (
            <Row key={r.id} row={r} tab={tab} canSend={canSend} lookup={lookups[r.id]} onSend={() => setSending(r)} />
          ))}
        </ul>
      )}

      {sending && <SendEmailDialog row={sending} onClose={() => setSending(null)} />}
    </div>
  );
}

const LOOKUP_LABEL: Record<LookupState, string> = {
  pending: "Looking up contact…",
  ok: "Contact found",
  none: "No address found",
  error: "Lookup failed",
};

function Row({ row, tab, canSend, lookup, onSend }: { row: AdminRow; tab: Tab; canSend: boolean; lookup?: LookupState; onSend: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const href = `/report/${encodeURIComponent(row.id)}`;
  const c = row.contact;

  return (
    <li className="flex flex-wrap items-center gap-4 px-5 py-4">
      <span aria-hidden className="hidden size-10 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand sm:grid">
        <FileText className="size-[18px]" />
      </span>
      <div className="min-w-0 flex-1">
        <Link href={href} className="block truncate text-[15px] font-medium text-ink hover:text-brand-strong">{row.title}</Link>
        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted">
          <span className="rounded-md border border-rule bg-paper px-1.5 py-0.5 font-mono">{row.source}</span>
          <SeverityMark severity={row.severity} />
          {row.lines.length > 0 && <span className="font-mono text-ink-2">{row.lines.join(", ")}</span>}
          <span className="tnum">{formatDate(row.date)}</span>
          {c?.status === "sent" && <span className="text-ink-2">· {ADMIN.sentOn(formatDate(c.at), c.to ?? "?")}</span>}
          {c?.status === "test" && <span>· {ADMIN.testOn(formatDate(c.at))}</span>}
          {c?.status === "dismissed" && <span>· {DISMISS_REASONS[c.reason ?? ""] ?? c.reason}</span>}
          {tab === "todo" && lookup && <span>· {LOOKUP_LABEL[lookup]}</span>}
        </div>
        {error && <p role="alert" className="mt-1 text-xs text-sev-critical">{error}</p>}
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <Link href={href} className="btn">{ADMIN.viewReport}</Link>
        {tab === "todo" && (
          <>
            <button type="button" onClick={onSend} disabled={!canSend} className="btn border-brand/40 text-brand-strong disabled:cursor-not-allowed disabled:opacity-50">
              <Mail aria-hidden className="size-4" />
              {ADMIN.send}
            </button>
            <DismissControl id={row.id} onError={setError} />
          </>
        )}
        {tab === "dismissed" && (
          <button
            type="button"
            disabled={pending}
            className="btn disabled:opacity-50"
            onClick={() =>
              start(async () => {
                const res = await restore(row.id);
                if (!res.ok) setError(res.error);
                else router.refresh();
              })
            }
          >
            <Undo2 aria-hidden className="size-4" />
            {ADMIN.restore}
          </button>
        )}
      </div>
    </li>
  );
}
