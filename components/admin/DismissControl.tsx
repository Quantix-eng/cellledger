"use client";

import { Ban } from "lucide-react";
import { useState, useTransition } from "react";
import type { ActionResult } from "@/app/admin/actions";
import { ADMIN, DISMISS_REASONS } from "@/lib/copy";

// "Dismiss" asks for a reason, so a reviewer's decision not to contact is explained and reversible.
// The caller decides what dismissing does: the Server Action (admin) or a local change (sandbox).
export function DismissControl({
  onDismiss,
  onError,
}: {
  onDismiss: (reason: string) => Promise<ActionResult>;
  onError: (e: string | null) => void;
}) {
  const [reason, setReason] = useState("false_positive");
  const [pending, start] = useTransition();
  return (
    <details className="relative">
      <summary className="btn cursor-pointer list-none">
        <Ban aria-hidden className="size-4" />
        {ADMIN.dismiss}
      </summary>
      <div className="card absolute right-0 z-10 mt-2 w-80 p-3">
        <label className="flex flex-col gap-1 text-xs text-muted">
          Reason
          <select value={reason} onChange={(e) => setReason(e.target.value)} className="rounded-lg border border-rule-strong bg-surface py-2 pl-3 text-sm text-ink">
            {Object.entries(DISMISS_REASONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        <button
          type="button"
          disabled={pending}
          className="btn mt-2 w-full justify-center disabled:opacity-50"
          onClick={() =>
            start(async () => {
              const res = await onDismiss(reason);
              onError(res.ok ? null : res.error);
            })
          }
        >
          {pending ? "…" : ADMIN.dismiss}
        </button>
      </div>
    </details>
  );
}
