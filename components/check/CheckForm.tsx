"use client";

import { useRouter } from "next/navigation";
import { ArrowRight, Link2, Loader2 } from "lucide-react";
import { useId, useState } from "react";
import { parsePaperInput, type PaperRef } from "@/lib/parse-input";

export type IndexEntry = { id: string; doi: string | null; pmid: string | null; ppr: string | null };

type Outcome = { kind: "error"; message: string } | { kind: "not_found"; ref: PaperRef } | null;

function lookup(index: IndexEntry[], ref: PaperRef) {
  return index.find((e) =>
    ref.kind === "doi" ? e.doi === ref.value : ref.kind === "pmid" ? e.pmid === ref.value : e.ppr === ref.value,
  );
}

export function CheckForm({ index, scanLabel }: { index: IndexEntry[]; scanLabel: string | null }) {
  const router = useRouter();
  const inputId = useId();
  const msgId = useId();
  const [value, setValue] = useState("");
  const [outcome, setOutcome] = useState<Outcome>(null);
  const [pending, setPending] = useState(false);

  function submit(e: React.FormEvent) {
    e.preventDefault();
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
        className="flex items-center gap-2 rounded-2xl border border-rule bg-surface p-2 shadow-bar transition-colors focus-within:border-brand/50"
      >
        <span aria-hidden className="ml-1 grid size-10 shrink-0 place-items-center rounded-xl border border-rule text-muted">
          <Link2 className="size-[18px]" />
        </span>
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
          placeholder="Paste a bioRxiv or medRxiv link, a DOI or a PMID"
          autoComplete="off"
          spellCheck={false}
          className="min-w-0 flex-1 bg-transparent px-1 py-2 text-[15px] placeholder:text-muted focus:outline-none"
        />
        <button
          type="submit"
          disabled={pending}
          aria-label="Check this preprint"
          className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-brand to-brand-2 text-white shadow-sm transition-opacity hover:opacity-90 disabled:opacity-60"
        >
          {pending ? <Loader2 className="size-[18px] animate-spin" /> : <ArrowRight className="size-[18px]" />}
        </button>
      </form>

      <div id={msgId} aria-live="polite" className="mt-3 text-left text-sm">
        {outcome?.kind === "error" && <p className="text-sev-critical">{outcome.message}</p>}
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
