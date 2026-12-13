"use client";

import { AlertTriangle, Check, Copy } from "lucide-react";
import Link from "next/link";
import { DRAFT_WARNING } from "@/lib/copy";
import { useState } from "react";

// Copies the author draft to the clipboard. Nothing is sent: the person pastes it where they choose.
// The full text stays visible under "Preview", so what is copied is never hidden. The false-positive
// warning is always visible next to the button (user decision 2026-12-13).
export function CopyDraft({ text }: { text: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      setState("failed");
    }
    setTimeout(() => setState("idle"), 2500);
  }

  return (
    <div>
      <DraftWarning />
      <button type="button" onClick={copy} className="btn">
        {state === "copied" ? <Check aria-hidden className="size-4 text-sev-none" /> : <Copy aria-hidden className="size-4" />}
        {state === "copied" ? "Copied" : "Copy polite reviewer/author draft"}
      </button>
      <span role="status" className="sr-only">{state === "copied" ? "Draft copied to the clipboard" : ""}</span>
      {state === "failed" && <p className="mt-2 text-sm text-sev-critical">Copy failed. Select the text in the preview instead.</p>}
      <details className="mt-2 text-xs">
        <summary className="cursor-pointer text-muted hover:text-ink">Preview the draft (copy only, nothing is sent)</summary>
        <pre className="mt-2 max-h-72 overflow-auto rounded-lg border border-rule bg-paper p-3 font-sans text-sm leading-relaxed whitespace-pre-wrap text-ink-2">
          {text}
        </pre>
      </details>
    </div>
  );
}

export function DraftWarning() {
  return (
    <p role="note" className="mb-3 flex gap-2 rounded-lg border border-sev-medium/30 bg-sev-medium-soft px-3 py-2 text-sm text-ink-2">
      <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0 text-sev-medium" />
      <span>
        <span className="font-medium text-ink">{DRAFT_WARNING.title}.</span> {DRAFT_WARNING.body}{" "}
        <Link href={DRAFT_WARNING.sourceHref} className="link">{DRAFT_WARNING.sourceLabel}</Link>
      </span>
    </p>
  );
}
