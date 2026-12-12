"use client";

import { ArrowRight, FileText, FileUp, Loader2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { parsePaperInput, type PaperRef } from "@/lib/parse-input";

export type IndexEntry = { id: string; doi: string | null; pmid: string | null; ppr: string | null };

type Outcome =
  | { kind: "error"; message: string }
  | { kind: "not_found"; ref: PaperRef }
  | { kind: "pdf_pending"; name: string }
  | null;

const MAX_PDF_MB = 50;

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
    if (f.size > MAX_PDF_MB * 1024 * 1024)
      return setOutcome({ kind: "error", message: `This PDF is larger than ${MAX_PDF_MB} MB.` });
    setFile(f);
    setOutcome(null);
  }

  function clearFile() {
    setFile(null);
    setOutcome(null);
    if (fileRef.current) fileRef.current.value = "";
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (file) {
      // PDF audit (CLAUDE.md section 12, option b): text is extracted in the browser and only the
      // Methods section is sent to a server function. That function does not exist yet.
      return setOutcome({ kind: "pdf_pending", name: file.name });
    }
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
        {outcome?.kind === "pdf_pending" && (
          <div className="card px-4 py-3 text-ink-2">
            <p className="text-ink">PDF checks are not available yet.</p>
            <p className="mt-1">
              <span className="font-medium">{outcome.name}</span> was not uploaded: it stays in your browser. For now,
              paste the preprint link instead.
            </p>
          </div>
        )}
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
