"use client";

import { ArrowRight, CheckCircle2, FileText, FileUp, Loader2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { parsePaperInput, type PaperRef } from "@/lib/parse-input";
import { extractMethodsFromPdf, PdfError, type PdfExtraction } from "@/lib/pdf-extract";
import { PDF_LIMITS } from "@/lib/pdf-methods";

export type IndexEntry = { id: string; doi: string | null; pmid: string | null; ppr: string | null };

type Outcome =
  | { kind: "error"; message: string }
  | { kind: "not_found"; ref: PaperRef }
  | { kind: "pdf_reading"; page: number; total: number }
  | { kind: "pdf_done"; name: string; result: PdfExtraction }
  | null;

function lookup(index: IndexEntry[], ref: PaperRef) {
  return index.find((e) =>
    ref.kind === "doi" ? e.doi === ref.value : ref.kind === "pmid" ? e.pmid === ref.value : e.ppr === ref.value,
  );
}

function isPdf(f: File) {
  return f.type === "application/pdf" || /\.pdf$/i.test(f.name);
}

const sizeLabel = (b: number) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1)} MB`);

export function CheckForm({ index, scanLabel }: { index: IndexEntry[]; scanLabel: string | null }) {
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
    setPending(true);
    setOutcome({ kind: "pdf_reading", page: 0, total: 0 });
    try {
      const result = await extractMethodsFromPdf(f, (page, total) => setOutcome({ kind: "pdf_reading", page, total }));
      // Next step (not built): send result.blocks, never the file, to the audit endpoint.
      setOutcome({ kind: "pdf_done", name: f.name, result });
    } catch (err) {
      setOutcome({
        kind: "error",
        message: err instanceof PdfError ? err.message : "This PDF could not be read.",
      });
    } finally {
      setPending(false);
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pending) return;
    if (file) return void checkPdf(file);
    const parsed = parsePaperInput(value);
    if (!parsed.ok) return setOutcome({ kind: "error", message: parsed.message });
    const hit = lookup(index, parsed.ref);
    if (!hit) return setOutcome({ kind: "not_found", ref: parsed.ref });
    setOutcome(null);
    setPending(true);
    router.push(`/report/${encodeURIComponent(hit.id)}`);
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
              Preprint link, DOI or PubMed ID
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
              className="min-w-0 flex-1 bg-transparent px-1 py-2 text-[15px] placeholder:text-muted focus:outline-none"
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
        {outcome?.kind === "error" && <p className="text-center text-sev-critical">{outcome.message}</p>}
        {outcome?.kind === "pdf_reading" && (
          <p className="flex items-center justify-center gap-2 text-ink-2">
            <Loader2 aria-hidden className="size-4 animate-spin text-brand" />
            {outcome.total ? `Reading page ${outcome.page} of ${outcome.total}…` : "Opening the PDF…"}
          </p>
        )}
        {outcome?.kind === "pdf_done" && <PdfResult name={outcome.name} r={outcome.result} />}
        {outcome?.kind === "not_found" && (
          <div className="card px-4 py-3 text-ink-2">
            <p className="text-ink">
              <span className="font-mono">{outcome.ref.value}</span> is not in the ledger.
            </p>
            <p className="mt-1">
              The ledger lists the preprints where the last scan{scanLabel ? ` (${scanLabel})` : ""} found a flagged
              cell line. A preprint that is not listed may be clean, or may not have been scanned: we cannot tell which
              yet. Checking a paper outside the scan is not available yet.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function PdfResult({ name, r }: { name: string; r: PdfExtraction }) {
  const capped = r.pages > r.pagesRead;
  return (
    <div className="card px-4 py-3 text-ink-2">
      {!r.hasText ? (
        <p className="text-ink">This PDF has no text layer (it may be a scanned image), so it cannot be checked.</p>
      ) : r.blocks.length === 0 ? (
        <>
          <p className="text-ink">No Methods section heading was found in {name}.</p>
          <p className="mt-1">CellLedger reads only the Methods section, so this PDF cannot be checked.</p>
        </>
      ) : (
        <>
          <p className="flex items-center gap-2 text-ink">
            <CheckCircle2 aria-hidden className="size-4 shrink-0 text-sev-none" />
            Methods section found: {r.words.toLocaleString("en-US")} words.
          </p>
          <p className="mt-1">
            Matching against the register is not available yet. Nothing was sent: the text stays in your browser.
          </p>
          <details className="mt-2">
            <summary className="cursor-pointer text-brand-strong">Show the extracted Methods text</summary>
            <div className="mt-2 max-h-64 space-y-2 overflow-y-auto rounded-lg border border-rule bg-paper p-3 text-[13px] leading-relaxed">
              {r.blocks.map((b, i) => <p key={i}>{b.text}</p>)}
            </div>
          </details>
        </>
      )}
      {capped && <p className="mt-1 text-xs text-muted">Only the first {r.pagesRead} of {r.pages} pages were read.</p>}
    </div>
  );
}
