"use client";

import { FileText, Mail, RotateCcw, Search, Undo2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState, useTransition } from "react";
import { dismiss, restore, type ActionResult } from "@/app/admin/actions";
import { SeverityMark } from "@/components/ledger/SeverityMark";
import type { EmailReport } from "@/lib/contacts/email-input";
import type { ContactRecord } from "@/lib/contacts/store";
import { ADMIN, DISMISS_REASONS, SANDBOX, SEVERITY } from "@/lib/copy";
import { formatDate } from "@/lib/format";
import { SEVERITIES, type Severity } from "@/lib/schemas";
import { DismissControl } from "./DismissControl";
import { LookupAll, type LookupState } from "./LookupAll";
import { SendEmailDialog, type SandboxSend } from "./SendEmailDialog";
import { ToastView, useToast } from "./Toast";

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

/**
 * Sandbox (/admin/sandbox): what the simulated dashboard needs to work without any server call.
 * The e-mail input of each study is built on the server from the public scan, as the real
 * contact route does; every decision is kept in this tab's memory only.
 */
export type SandboxKit = { emails: Record<string, EmailReport>; siteUrl: string; signature: string };

/** What the row buttons do: Server Actions (admin) or local changes (sandbox). */
type Ops = {
  dismiss: (id: string, reason: string) => Promise<ActionResult>;
  restore: (id: string) => Promise<ActionResult>;
};

type Tab = "todo" | "sent" | "dismissed";
const TABS: Tab[] = ["todo", "sent", "dismissed"];
const FILTERABLE = SEVERITIES.filter((s) => s !== "none" && s !== "info" && s !== "critical").reverse();

const tabOf = (r: AdminRow): Tab =>
  r.contact?.status === "sent" ? "sent" : r.contact?.status === "dismissed" ? "dismissed" : "todo";

const field = "rounded-lg border border-rule-strong bg-surface py-2 text-sm text-ink focus:border-brand/50 focus:outline-none";

export function AdminDashboard({ rows: initial, canSend, sandbox }: { rows: AdminRow[]; canSend: boolean; sandbox?: SandboxKit }) {
  const router = useRouter();
  const { toast, notify, dismiss: closeToast } = useToast();
  // Sandbox only: contact decisions made in this tab, by study id (null = back to "To contact").
  const [local, setLocal] = useState<Record<string, ContactRecord | null>>({});
  const rows = useMemo(
    () => (sandbox ? initial.map((r) => (r.id in local ? { ...r, contact: local[r.id] } : r)) : initial),
    [initial, local, sandbox],
  );
  const [tab, setTab] = useState<Tab>("todo");
  const [q, setQ] = useState("");
  const [sev, setSev] = useState<string>("all");
  const [sending, setSending] = useState<AdminRow | null>(null);
  const [lookups, setLookups] = useState<Record<string, LookupState>>({});

  const ops = useMemo<Ops>(() => {
    if (!sandbox) {
      const refreshed = (fn: () => Promise<ActionResult>) => async () => {
        const res = await fn();
        if (res.ok) router.refresh();
        return res;
      };
      return {
        dismiss: (id, reason) => refreshed(() => dismiss(id, reason))(),
        restore: (id) => refreshed(() => restore(id))(),
      };
    }
    const set = (id: string, c: ContactRecord | null) => setLocal((m) => ({ ...m, [id]: c }));
    return {
      dismiss: async (id, reason) => {
        set(id, { id, status: "dismissed", reason, at: new Date().toISOString() });
        notify(SANDBOX.dismissedToast);
        return { ok: true };
      },
      restore: async (id) => {
        set(id, null);
        notify(SANDBOX.restoredToast);
        return { ok: true };
      },
    };
  }, [sandbox, router, notify]);

  const onSent = useCallback(
    (c: ContactRecord) => {
      setLocal((m) => ({ ...m, [c.id]: c }));
      notify(SANDBOX.sentToast(c.to ?? "?"));
    },
    [notify],
  );

  // Stable while the dialog is open: the dialog reloads whenever this object changes.
  const sendingId = sending?.id;
  const sandboxSend = useMemo<SandboxSend | undefined>(() => {
    const email = sandbox && sendingId ? sandbox.emails[sendingId] : undefined;
    return sandbox && email ? { email, siteUrl: sandbox.siteUrl, signature: sandbox.signature, onSent } : undefined;
  }, [sandbox, sendingId, onSent]);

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
        <LookupAll simulate={Boolean(sandbox)} ids={shown.map((r) => r.id)} onResult={(id, s) => setLookups((m) => ({ ...m, [id]: s }))} />
      )}
      {sandbox && Object.keys(local).length > 0 && (
        <button
          type="button"
          className="btn mt-3"
          onClick={() => {
            setLocal({});
            setLookups({});
            notify(SANDBOX.resetToast);
          }}
        >
          <RotateCcw aria-hidden className="size-4" />
          {SANDBOX.reset}
        </button>
      )}

      {shown.length === 0 ? (
        <p className="card mt-4 px-5 py-6 text-sm text-ink-2">{ADMIN.empty[tab]}</p>
      ) : (
        <ul className="card mt-4 divide-y divide-rule">
          {shown.map((r) => (
            <Row key={r.id} row={r} tab={tab} canSend={canSend} sandbox={Boolean(sandbox)} ops={ops} lookup={lookups[r.id]} onSend={() => setSending(r)} />
          ))}
        </ul>
      )}

      {sending && (
        <SendEmailDialog
          row={sending}
          onClose={() => setSending(null)}
          sandbox={sandboxSend}
        />
      )}
      {sandbox && <ToastView toast={toast} onClose={closeToast} />}
    </div>
  );
}

const LOOKUP_LABEL: Record<LookupState, string> = {
  pending: "Looking up contact…",
  ok: "Contact found",
  none: "No address found",
  error: "Lookup failed",
};

function Row({
  row,
  tab,
  canSend,
  sandbox,
  ops,
  lookup,
  onSend,
}: {
  row: AdminRow;
  tab: Tab;
  canSend: boolean;
  sandbox: boolean;
  ops: Ops;
  lookup?: LookupState;
  onSend: () => void;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const href = `/report/${encodeURIComponent(row.id)}`;
  // In the sandbox a report opens in a new tab, so the simulated decisions of this tab are kept.
  const external = sandbox ? { target: "_blank", rel: "noopener" } : {};
  const c = row.contact;

  return (
    <li className="flex flex-wrap items-center gap-4 px-5 py-4">
      <span aria-hidden className="hidden size-10 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand sm:grid">
        <FileText className="size-[18px]" />
      </span>
      <div className="min-w-0 flex-1">
        <Link href={href} {...external} className="block truncate text-[15px] font-medium text-ink hover:text-brand-strong">{row.title}</Link>
        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted">
          <span className="rounded-md border border-rule bg-paper px-1.5 py-0.5 font-mono">{row.source}</span>
          <SeverityMark severity={row.severity} />
          {row.lines.length > 0 && <span className="font-mono text-ink-2">{row.lines.join(", ")}</span>}
          <span className="tnum">{formatDate(row.date)}</span>
          {c?.status === "sent" && <span className="text-ink-2">· {ADMIN.sentOn(formatDate(c.at), c.to ?? "?")}{sandbox ? " (simulated)" : ""}</span>}
          {c?.status === "test" && <span>· {ADMIN.testOn(formatDate(c.at))}</span>}
          {c?.status === "dismissed" && <span>· {DISMISS_REASONS[c.reason ?? ""] ?? c.reason}</span>}
          {tab === "todo" && lookup && <span>· {LOOKUP_LABEL[lookup]}</span>}
        </div>
        {error && <p role="alert" className="mt-1 text-xs text-sev-critical">{error}</p>}
      </div>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <Link href={href} {...external} className="btn">{ADMIN.viewReport}</Link>
        {tab === "todo" && (
          <>
            <button type="button" onClick={onSend} disabled={!canSend} className="btn border-brand/40 text-brand-strong disabled:cursor-not-allowed disabled:opacity-50">
              <Mail aria-hidden className="size-4" />
              {ADMIN.send}
            </button>
            <DismissControl onDismiss={(reason) => ops.dismiss(row.id, reason)} onError={setError} />
          </>
        )}
        {tab === "dismissed" && (
          <button
            type="button"
            disabled={pending}
            className="btn disabled:opacity-50"
            onClick={() =>
              start(async () => {
                const res = await ops.restore(row.id);
                setError(res.ok ? null : res.error);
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
