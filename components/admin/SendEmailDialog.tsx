"use client";

import { ExternalLink, Loader2, RotateCcw, Send, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Candidate } from "@/lib/contacts/extract";
import { cleanName, digest, type EmailReport } from "@/lib/contacts/email-input";
import type { ContactRecord } from "@/lib/contacts/store";
import { ADMIN, authorNotificationEmail, CANDIDATE_SOURCE, EMAIL_TEMPLATE_VERSION, SANDBOX } from "@/lib/copy";
import type { AdminRow } from "./AdminDashboard";

type Lookup = { status: string; candidates: Candidate[]; source_url: string | null; cached: boolean; message: string | null };
type Data = {
  lookup: Lookup;
  email: { report: EmailReport; report_url: string; site_url: string; signature: string };
  mail: { enabled: boolean; ready: boolean; live: boolean; from: string | null; reply_to: string | null; test_recipient: string };
  store_error: string | null;
};

/** Sandbox: the e-mail input comes with the page and the send is simulated. No request is made. */
export type SandboxSend = {
  email: EmailReport;
  siteUrl: string;
  signature: string;
  onSent: (record: ContactRecord) => void;
};

const MANUAL = -1;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const isEmail = (s: string) => /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}$/.test(s);

// Confirmation before one e-mail is sent: who receives it, the exact text, and the detected
// sentence to review. The reviewer must tick the confirmation box; the server rebuilds the same
// text and refuses the send if it differs from this preview.
export function SendEmailDialog({ row, onClose, sandbox }: { row: AdminRow; onClose: () => void; sandbox?: SandboxSend }) {
  const ref = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [data, setData] = useState<Data | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [choice, setChoice] = useState<number>(0);
  const [manual, setManual] = useState("");
  const [reviewed, setReviewed] = useState(false);
  const [state, setState] = useState<{ kind: "idle" | "sending" | "error" | "done"; msg?: string; live?: boolean }>({ kind: "idle" });

  const load = useCallback(async (refresh = false) => {
    setData(null);
    setLoadError(null);
    if (sandbox) {
      // Same shape as GET /api/admin/contact/[id], built locally with an example address.
      await wait(450);
      setData({
        lookup: {
          status: "ok",
          candidates: [{ ...SANDBOX.candidate, source: "corresponding_author" }],
          source_url: null,
          cached: false,
          message: null,
        },
        email: {
          report: sandbox.email,
          report_url: `${sandbox.siteUrl}/report/${encodeURIComponent(row.id)}`,
          site_url: sandbox.siteUrl,
          signature: sandbox.signature,
        },
        mail: { enabled: true, ready: true, live: true, from: SANDBOX.from, reply_to: null, test_recipient: "" },
        store_error: null,
      });
      setChoice(0);
      return;
    }
    try {
      const res = await fetch(`/api/admin/contact/${encodeURIComponent(row.id)}${refresh ? "?refresh=1" : ""}`, { cache: "no-store" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `Error ${res.status}`);
      setData(body);
      setChoice(body.lookup.candidates.length ? 0 : MANUAL);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Could not load this study.");
    }
  }, [row.id, sandbox]);

  useEffect(() => {
    ref.current?.showModal();
    void load();
  }, [load]);

  const picked: Candidate | null = data && choice >= 0 ? data.lookup.candidates[choice] ?? null : null;
  const to = picked ? picked.email : manual.trim();
  const name = picked ? cleanName(picked.name) : null;

  const email = useMemo(
    () =>
      data
        ? authorNotificationEmail(data.email.report, {
            recipientName: name,
            reportUrl: data.email.report_url,
            siteUrl: data.email.site_url,
            signature: data.email.signature,
          })
        : null,
    [data, name],
  );

  const canSend = Boolean(data?.mail.ready && email && isEmail(to) && reviewed && state.kind !== "sending" && state.kind !== "done");

  async function send() {
    if (!email || !canSend) return;
    setState({ kind: "sending" });
    if (sandbox) {
      await wait(700);
      sandbox.onSent({
        id: row.id,
        status: "sent",
        to,
        to_name: name,
        recipient_source: picked ? "extracted" : "manual",
        subject: email.subject,
        template_version: EMAIL_TEMPLATE_VERSION,
        at: new Date().toISOString(),
      });
      ref.current?.close();
      return;
    }
    try {
      const res = await fetch("/api/admin/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: row.id,
          to,
          name,
          recipient_source: picked ? "extracted" : "manual",
          reviewed: true,
          digest: await digest(email.subject, email.text),
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) return setState({ kind: "error", msg: body.error ?? `Error ${res.status}` });
      setState({ kind: "done", live: body.live, msg: body.warning });
      router.refresh();
    } catch {
      setState({ kind: "error", msg: "The request did not reach the server. Nothing was sent from this tab." });
    }
  }

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="send-title"
      className="m-auto w-[min(56rem,calc(100vw-2rem))] max-h-[calc(100vh-2rem)] overflow-auto rounded-2xl border border-rule bg-surface p-0 text-ink shadow-card backdrop:bg-ink/40"
    >
      <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-rule bg-surface px-6 py-4">
        <div className="min-w-0">
          <h2 id="send-title" className="text-lg font-semibold">{ADMIN.dialog.title}</h2>
          <p className="truncate text-sm text-ink-2">{row.title}</p>
        </div>
        <button type="button" onClick={() => ref.current?.close()} className="rounded-lg p-1.5 text-muted hover:bg-paper hover:text-ink" aria-label={ADMIN.dialog.cancel}>
          <X className="size-5" />
        </button>
      </div>

      <div className="space-y-6 px-6 py-5">
        {loadError && (
          <div role="alert" className="text-sm text-sev-critical">
            {loadError}{" "}
            <button type="button" className="link" onClick={() => load()}>{ADMIN.dialog.retry}</button>
          </div>
        )}
        {!data && !loadError && (
          <p role="status" className="flex items-center gap-2 text-sm text-ink-2">
            <Loader2 aria-hidden className="size-4 animate-spin" />
            {ADMIN.dialog.lookingUp}
          </p>
        )}

        {data && email && (
          <>
            {/* 1. Recipient */}
            <fieldset>
              <legend className="eyebrow">{ADMIN.dialog.recipient}</legend>
              {data.lookup.message && (
                <p className="mt-2 text-sm text-sev-medium">
                  {data.lookup.message}{" "}
                  {data.lookup.status === "timeout" && (
                    <button type="button" className="link" onClick={() => load(true)}>
                      <RotateCcw aria-hidden className="inline size-3.5" /> {ADMIN.dialog.retry}
                    </button>
                  )}
                </p>
              )}
              <div className="mt-2 space-y-1.5">
                {data.lookup.candidates.map((c, i) => (
                  <label key={c.email} className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-rule px-3 py-2 text-sm has-[:checked]:border-brand/50 has-[:checked]:bg-brand-soft">
                    <input type="radio" name="to" checked={choice === i} onChange={() => setChoice(i)} className="mt-1" />
                    <span>
                      <span className="font-medium">{c.name ?? "Name not given"}</span> · <span className="font-mono">{c.email}</span>
                      <span className="block text-xs text-muted">{CANDIDATE_SOURCE[c.source]}</span>
                    </span>
                  </label>
                ))}
                <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-rule px-3 py-2 text-sm has-[:checked]:border-brand/50 has-[:checked]:bg-brand-soft">
                  <input type="radio" name="to" checked={choice === MANUAL} onChange={() => setChoice(MANUAL)} />
                  <span className="shrink-0">{ADMIN.dialog.other}</span>
                  <input
                    type="email"
                    value={manual}
                    onChange={(e) => { setManual(e.target.value); setChoice(MANUAL); }}
                    placeholder={ADMIN.dialog.otherPlaceholder}
                    className="min-w-0 flex-1 rounded-md border border-rule-strong bg-surface px-2 py-1 font-mono text-sm focus:border-brand/50 focus:outline-none"
                  />
                </label>
              </div>
              {sandbox && <p className="mt-1.5 text-xs text-muted">{SANDBOX.candidateNote}</p>}
              {data.lookup.source_url && (
                <p className="mt-1.5 text-xs text-muted">
                  Source: Europe PMC full text{data.lookup.cached ? " (cached)" : ""}.{" "}
                  {data.email.report.article_url && (
                    <a href={data.email.report.article_url} target="_blank" rel="noreferrer" className="link">
                      Open the article <ExternalLink aria-hidden className="inline size-3" />
                    </a>
                  )}
                </p>
              )}
            </fieldset>

            {/* 2. What a person must review */}
            <section>
              <h3 className="eyebrow">{ADMIN.dialog.detected}</h3>
              <ul className="mt-2 space-y-2">
                {data.email.report.lines.map((l) => (
                  <li key={l.ac} className="rounded-lg border border-rule bg-paper px-3 py-2 text-sm">
                    <span className="font-mono font-medium">{l.cell_line}</span>
                    <span className="text-muted"> · {l.ac}</span>
                    {l.sentence && <p className="mt-1 text-ink-2">“{l.sentence}”</p>}
                    {l.str_sentence && <p className="mt-1 text-xs text-sev-high">STR claim: “{l.str_sentence}”</p>}
                  </li>
                ))}
              </ul>
            </section>

            {/* 3. The exact e-mail */}
            <section>
              <h3 className="eyebrow">E-mail</h3>
              <dl className="mt-2 grid grid-cols-[6rem_1fr] gap-x-3 gap-y-1 text-sm">
                <dt className="text-muted">{ADMIN.dialog.from}</dt>
                <dd className="font-mono">{data.mail.from ?? "not configured"}</dd>
                {data.mail.reply_to && (<><dt className="text-muted">{ADMIN.dialog.replyTo}</dt><dd className="font-mono">{data.mail.reply_to}</dd></>)}
                <dt className="text-muted">{ADMIN.dialog.to}</dt>
                <dd className="font-mono">{sandbox ? SANDBOX.to(to) : data.mail.live ? to || "none chosen" : ADMIN.dialog.testTo(to)}</dd>
                <dt className="text-muted">{ADMIN.dialog.subject}</dt>
                <dd>{data.mail.live ? "" : "[TEST] "}{email.subject}</dd>
              </dl>
              <pre className="mt-3 max-h-80 overflow-auto rounded-lg border border-rule bg-paper p-3 font-sans text-[13px] leading-relaxed whitespace-pre-wrap text-ink-2">
                {email.text}
              </pre>
            </section>
          </>
        )}
      </div>

      <div className="sticky bottom-0 border-t border-rule bg-surface px-6 py-4">
        {data && (
          <label className="flex items-start gap-2.5 text-sm">
            <input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} disabled={state.kind === "done"} className="mt-0.5" />
            {ADMIN.dialog.confirm}
          </label>
        )}
        {data?.store_error && <p role="alert" className="mt-2 text-sm text-sev-critical">{data.store_error}</p>}
        {data && !data.mail.ready && <p role="alert" className="mt-2 text-sm text-sev-critical">{data.mail.enabled ? ADMIN.errors.mailConfig : ADMIN.errors.mailDisabled}</p>}
        {state.kind === "error" && <p role="alert" className="mt-2 text-sm text-sev-critical">{state.msg}</p>}
        {state.kind === "done" && (
          <p role="status" className="mt-2 text-sm text-sev-none">
            {state.live ? ADMIN.dialog.sent : ADMIN.dialog.testSent} {state.msg}
          </p>
        )}
        <div className="mt-3 flex justify-end gap-2">
          <button type="button" className="btn" onClick={() => ref.current?.close()}>
            {state.kind === "done" ? "Close" : ADMIN.dialog.cancel}
          </button>
          {state.kind !== "done" && (
            <button
              type="button"
              onClick={send}
              disabled={!canSend}
              className="inline-flex items-center gap-2 rounded-[0.625rem] border border-brand bg-brand px-3.5 py-2 text-sm font-medium text-white transition-colors hover:bg-brand-strong disabled:cursor-not-allowed disabled:opacity-50"
            >
              {state.kind === "sending" ? <Loader2 aria-hidden className="size-4 animate-spin" /> : <Send aria-hidden className="size-4" />}
              {state.kind === "sending" ? ADMIN.dialog.sending : sandbox ? SANDBOX.submit : ADMIN.dialog.submit}
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}
