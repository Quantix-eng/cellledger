"use client";

import { ArrowRight, FileText, FileUp, Loader2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { parsePaperInput, type PaperRef } from "@/lib/parse-input";
import { extractMethodsFromPdf, PdfError, type PdfExtraction } from "@/lib/pdf-extract";
import { PDF_LIMITS } from "@/lib/pdf-methods";

export type IndexEntry = { id: string; doi: string | null; pmid: string | null; pmcid: string | null; ppr: string | null };

type Outcome =
  | { kind: "error"; message: string; suggestPdf?: boolean; retry?: boolean; paperUrl?: string }
  | { kind: "analysing"; what: string }
  | { kind: "pdf_reading"; page: number; total: number }
  | { kind: "pdf_unreadable"; name: string; result: PdfExtraction }
  | null;

function lookup(index: IndexEntry[], ref: PaperRef) {
  return index.find((e) =>
    ref.kind === "doi" ? e.doi === ref.value
    : ref.kind === "pmid" ? e.pmid === ref.value
    : ref.kind === "pmcid" ? e.pmcid === ref.value
    : e.ppr === ref.value,
  );
}

type AuditFailure = { ok: false; message: string; status: number; code: string; retryable: boolean; paperUrl?: string };

// Codes where the paper cannot be read from PMC / Europe PMC: the PDF is the way forward.
const PDF_CODES = new Set(["no_open_fulltext", "not_found", "not_indexed", "no_methods", "pdf_unavailable"]);
const PAPER_URL = /^https:\/\/(doi\.org|pmc\.ncbi\.nlm\.nih\.gov|pubmed\.ncbi\.nlm\.nih\.gov|europepmc\.org|www\.biorxiv\.org|www\.medrxiv\.org)\//;

// The server answers {error, code, retryable} with a clear message. Anything else (a platform timeout page,
// a dropped connection) is turned into a plain sentence here, so the visitor never sees raw output.
async function postAudit(body: unknown): Promise<{ ok: true; id: string } | AuditFailure> {
  let res: Response;
  try {
    res = await fetch("/api/audit", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(70_000),
    });
  } catch (e) {
    const timeout = e instanceof DOMException && e.name === "TimeoutError";
    return {
      ok: false,
      status: 0,
      code: timeout ? "timeout" : "network",
      retryable: true,
      message: timeout
        ? "The analysis is taking too long. Try again in a minute."
        : "The server could not be reached. Check your connection and try again.",
    };
  }
  const data = (await res.json().catch(() => null)) as
    | { id?: unknown; error?: unknown; code?: unknown; retryable?: unknown; paper_url?: unknown }
    | null;
  if (res.ok && data && typeof data.id === "string" && /^[A-Za-z0-9_.-]+$/.test(data.id)) return { ok: true, id: data.id };
  const code = typeof data?.code === "string" ? data.code : res.status >= 500 ? "server_error" : "unknown";
  const retryable = typeof data?.retryable === "boolean" ? data.retryable : res.status >= 500 || res.status === 0;
  const paperUrl = typeof data?.paper_url === "string" && PAPER_URL.test(data.paper_url) ? data.paper_url : undefined;
  const message =
    typeof data?.error === "string" && data.error
      ? data.error
      : res.status === 504
        ? "The analysis took too long. Try again in a minute."
        : "The analysis failed. Try again later.";
  return { ok: false, status: res.status, message, code, retryable, paperUrl };
}

function isPdf(f: File) {
  return f.type === "application/pdf" || /\.pdf$/i.test(f.name);
}

const sizeLabel = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);

export function CheckForm({ index }: { index: IndexEntry[]; scanLabel?: string | null }) {
  const router = useRouter();
  const inputId = useId();
  const msgId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [pending, setPending] = useState(false);

  function pickFile(f: File | undefined) {
    if (!f) return;
    if (!isPdf(f)) return setOutcome({ kind: "error", message: "Only PDF files can be checked." });
    if (f.size > PDF_LIMITS.maxBytes) return setOutcome({ kind: "error", message: "This PDF is larger than 30 MB." });
    setFile(f);
    setOutcome(null);
  }

  function clearFile() {
    setFile(null);
    setOutcome(null);
    if (fileRef.current) fileRef.current.value = "";
  }

  async function checkPdf(f: File) {
    let keepPending = false; // stay "pending" while the report page loads
    setPending(true);
    setOutcome({ kind: "pdf_reading", page: 0, total: 0 });
    try {
      const result = await extractMethodsFromPdf(f, (page, total) => setOutcome({ kind: "pdf_reading", page, total }));
      if (!result.hasText || result.blocks.length === 0) return setOutcome({ kind: "pdf_unreadable", name: f.name, result });
      // Only the Methods text leaves the browser, never the file (CLAUDE.md section 12).
      setOutcome({ kind: "analysing", what: "Checking the Methods text against the register…" });
      const ans = await postAudit({ pdf: { title: f.name, blocks: result.blocks.map((b) => ({ text: b.text })) } });
      if (!ans.ok) return setOutcome({ kind: "error", message: ans.message });
      router.push(`/report/${encodeURIComponent(ans.id)}`);
      keepPending = true;
    } catch (err) {
      setOutcome({
        kind: "error",
        message: err instanceof PdfError ? err.message : "This PDF could not be read.",
      });
    } finally {
      if (!keepPending) setPending(false);
    }
  }

  async function checkLink(raw: string) {
    const parsed = parsePaperInput(raw);
    if (!parsed.ok) return setOutcome({ kind: "error", message: parsed.message });
    const hit = lookup(index, parsed.ref);
    if (hit) {
      setOutcome(null);
      setPending(true);
      return router.push(`/report/${encodeURIComponent(hit.id)}`);
    }
    // Not in the ledger yet: analyse it now and add it to the database.
    setPending(true);
    setOutcome({
      kind: "analysing",
      what: "Finding the full text (PubMed Central, bioRxiv / medRxiv, Europe PMC) and reading its Methods section. Usually a few seconds.",
    });
    const ans = await postAudit({ input: raw });
    if (!ans.ok) {
      setPending(false);
      return setOutcome({
        kind: "error",
        message: ans.message,
        suggestPdf: PDF_CODES.has(ans.code),
        retry: ans.retryable && ans.code !== "quota",
        paperUrl: ans.paperUrl,
      });
    }
    router.push(`/report/${encodeURIComponent(ans.id)}`);
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pending) return;
    if (file) return void checkPdf(file);
    void checkLink(value);
  }

  return (
    <div>
      <form
        onSubmit={submit}
        noValidate
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          pickFile(e.dataTransfer.files?.[0]);
        }}
        className={`flex items-center gap-2 rounded-2xl border bg-surface p-2 shadow-bar transition-colors focus-within:border-brand/60 ${
          dragging ? "border-brand border-dashed bg-brand-soft" : "border-rule-strong"
        }`}
      >
        <input
          ref={fileRef}
          type="file"
          accept="application/pdf,.pdf"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => pickFile(e.target.files?.[0])}
        />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          title="Upload a PDF"
          aria-label="Upload a PDF"
          className="ml-1 grid size-10 shrink-0 place-items-center rounded-xl border border-rule-strong text-ink-2 transition-colors hover:border-brand/50 hover:bg-brand-soft hover:text-brand-strong"
        >
          <FileUp className="size-[18px]" />
        </button>

        {file ? (
          <div className="flex min-w-0 flex-1 items-center gap-2 px-1">
            <span className="flex min-w-0 items-center gap-2 rounded-lg border border-rule bg-paper py-1 pr-1 pl-2.5 text-sm">
              <FileText aria-hidden className="size-4 shrink-0 text-brand" />
              <span className="truncate">{file.name}</span>
              <span className="shrink-0 text-xs text-muted">{sizeLabel(file.size)}</span>
              <button
                type="button"
                onClick={clearFile}
                aria-label="Remove this PDF"
                className="grid size-6 shrink-0 place-items-center rounded-md text-muted hover:bg-rule hover:text-ink"
              >
                <X className="size-3.5" />
              </button>
            </span>
          </div>
        ) : (
          <>
            <label htmlFor={inputId} className="sr-only">
              Paper or preprint link, DOI or PubMed ID
            </label>
            <input
              id={inputId}
              value={value}
              onChange={(e) => {
                setValue(e.target.value);
                if (outcome) setOutcome(null);
              }}
              aria-describedby={outcome ? msgId : undefined}
              aria-invalid={outcome?.kind === "error" || undefined}
              placeholder={dragging ? "Drop the PDF here" : "Paste a bioRxiv link, a DOI or a PMID, or upload a PDF"}
              autoComplete="off"
              spellCheck={false}
              className="min-w-0 flex-1 bg-transparent px-1 py-2 text-[17px] placeholder:text-muted focus:outline-none"
            />
          </>
        )}

        <button
          type="submit"
          disabled={pending}
          aria-label={file ? "Check this PDF" : "Check this preprint"}
          className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-brand to-brand-2 text-white shadow-[0_2px_8px_rgb(67_97_238/0.35)] transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          {pending ? <Loader2 className="size-[18px] animate-spin" /> : <ArrowRight className="size-[18px]" />}
        </button>
      </form>

      <div id={msgId} aria-live="polite" className="mt-3 text-left text-sm">
        {outcome?.kind === "error" && (
          <p role="alert" className="text-center text-sev-critical">
            {outcome.message}
            {(outcome.suggestPdf || outcome.retry) && (
              <span className="mt-1.5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
                {outcome.retry && (
                  <button type="button" onClick={() => void checkLink(value)} className="link text-brand-strong">
                    Try again
                  </button>
                )}
                {outcome.suggestPdf && (
                  <button type="button" onClick={() => fileRef.current?.click()} className="link text-brand-strong">
                    Upload the PDF instead
                  </button>
                )}
                {outcome.suggestPdf && outcome.paperUrl && (
                  <a href={outcome.paperUrl} target="_blank" rel="noopener noreferrer" className="link text-brand-strong">
                    {/\.pdf$/i.test(outcome.paperUrl)
                      ? `Download the PDF from ${/medrxiv/i.test(outcome.paperUrl) ? "medRxiv" : "bioRxiv"}`
                      : "Open the paper to download its PDF"}
                  </a>
                )}
              </span>
            )}
          </p>
        )}
        {outcome?.kind === "analysing" && (
          <p className="flex items-center justify-center gap-2 text-ink-2">
            <Loader2 aria-hidden className="size-4 shrink-0 animate-spin text-brand" />
            {outcome.what}
          </p>
        )}
        {outcome?.kind === "pdf_reading" && (
          <p className="flex items-center justify-center gap-2 text-ink-2">
            <Loader2 aria-hidden className="size-4 animate-spin text-brand" />
            {outcome.total ? `Reading page ${outcome.page} of ${outcome.total}…` : "Opening the PDF…"}
          </p>
        )}
        {outcome?.kind === "pdf_unreadable" && <PdfProblem name={outcome.name} r={outcome.result} />}
      </div>
    </div>
  );
}

function PdfProblem({ name, r }: { name: string; r: PdfExtraction }) {
  return (
    <div className="card px-4 py-3 text-ink-2">
      {!r.hasText ? (
        <p className="text-ink">This PDF has no text layer (it may be a scanned image), so it cannot be checked.</p>
      ) : (
        <>
          <p className="text-ink">No Methods section heading was found in {name}.</p>
          <p className="mt-1">CellLedger reads only the Methods section, so this PDF cannot be checked.</p>
        </>
      )}
      {r.pages > r.pagesRead && <p className="mt-1 text-sm text-muted">Only the first {r.pagesRead} of {r.pages} pages were read.</p>}
    </div>
  );
}
