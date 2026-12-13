"use client";

import { Contact } from "lucide-react";
import { useState } from "react";
import { ADMIN, SANDBOX } from "@/lib/copy";

export type LookupState = "pending" | "ok" | "none" | "error";

// Looks up the contact of every listed study ahead of time, three at a time, so the send dialog
// opens instantly later (results are cached 30 days on the server). Runs in this tab only.
// In the sandbox (simulate) no request is made: each study is marked "found" after a short delay.
export function LookupAll({ ids, onResult, simulate = false }: { ids: string[]; onResult: (id: string, s: LookupState) => void; simulate?: boolean }) {
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const running = progress !== null && progress.done < progress.total;

  async function run() {
    const queue = [...ids];
    let done = 0;
    setProgress({ done, total: queue.length });
    async function worker() {
      for (let id = queue.shift(); id; id = queue.shift()) {
        onResult(id, "pending");
        if (simulate) {
          await new Promise((r) => setTimeout(r, 250 + Math.random() * 450));
          onResult(id, "ok");
          done += 1;
          setProgress({ done, total: ids.length });
          continue;
        }
        try {
          const res = await fetch(`/api/admin/contact/${encodeURIComponent(id)}`, { cache: "no-store" });
          const body = await res.json();
          onResult(id, !res.ok ? "error" : body.lookup?.status === "ok" ? "ok" : body.lookup?.status === "none_found" ? "none" : "error");
        } catch {
          onResult(id, "error");
        }
        done += 1;
        setProgress({ done, total: ids.length });
      }
    }
    await Promise.all([worker(), worker(), worker()]);
  }

  return (
    <div className="mt-4 flex flex-wrap items-center gap-3 text-[14px] text-muted">
      <button type="button" onClick={run} disabled={running || ids.length === 0} className="btn disabled:opacity-50">
        <Contact aria-hidden className="size-4" />
        {ADMIN.lookupAll}
      </button>
      <span>{progress ? `${progress.done} / ${progress.total} looked up.` : simulate ? SANDBOX.lookupAllHint : ADMIN.lookupAllHint}</span>
    </div>
  );
}
