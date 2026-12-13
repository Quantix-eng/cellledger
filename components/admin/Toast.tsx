"use client";

import { CheckCircle2, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

export type Toast = { id: number; text: string };

/** One toast at a time; a new one replaces the previous. Hidden after 6 s. */
export function useToast() {
  const [toast, setToast] = useState<Toast | null>(null);
  const seq = useRef(0);
  const notify = useCallback((text: string) => setToast({ id: ++seq.current, text }), []);
  const dismiss = useCallback(() => setToast(null), []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast((cur) => (cur?.id === toast.id ? null : cur)), 6000);
    return () => clearTimeout(t);
  }, [toast]);
  return { toast, notify, dismiss };
}

// The live region stays mounted so screen readers announce each new message.
export function ToastView({ toast, onClose }: { toast: Toast | null; onClose: () => void }) {
  return (
    <div role="status" aria-live="polite" className="pointer-events-none fixed top-20 right-5 z-[62] flex max-w-sm justify-end">
      {toast && (
        <div key={toast.id} className="pointer-events-auto flex items-start gap-2.5 rounded-xl border border-sev-none/25 bg-surface px-4 py-3 text-sm text-ink shadow-card">
          <CheckCircle2 aria-hidden className="mt-0.5 size-4 shrink-0 text-sev-none" />
          <span className="flex-1">{toast.text}</span>
          <button type="button" onClick={onClose} aria-label="Close" className="-m-1 rounded p-1 text-muted hover:text-ink">
            <X className="size-4" />
          </button>
        </div>
      )}
    </div>
  );
}
