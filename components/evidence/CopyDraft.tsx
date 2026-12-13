"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";

// Copies the author draft to the clipboard. Nothing is sent: the person pastes it where they choose.
// The full text stays visible under "Preview", so what is copied is never hidden.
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
      <button type="button" onClick={copy} className="btn">
        {state === "copied" ? <Check aria-hidden className="size-4 text-sev-none" /> : <Copy aria-hidden className="size-4" />}
        {state === "copied" ? "Copied" : "Copy a polite draft to the authors"}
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
