import { FlaskConical, LogIn, X } from "lucide-react";
import Link from "next/link";
import { SANDBOX } from "@/lib/copy";

// Always-visible sandbox marker: a gradient ring around the window (decorative, clicks pass
// through) and a pinned banner with the way out. Rendered only by /admin/sandbox.
export function SandboxFrame() {
  return (
    <>
      <div aria-hidden className="sandbox-frame sandbox-gradient" />
      <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[61] flex justify-center px-4">
        <div
          role="region"
          aria-label={SANDBOX.badge}
          className="pointer-events-auto flex max-w-full flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-brand/25 bg-surface/95 py-2 pr-2 pl-2 text-[14px] text-ink-2 shadow-bar backdrop-blur"
        >
          <span className="sandbox-gradient inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold tracking-wide text-white uppercase">
            <FlaskConical aria-hidden className="size-3.5" />
            {SANDBOX.badge}
          </span>
          <span className="min-w-0 flex-1 basis-60">{SANDBOX.banner}</span>
          <span className="flex items-center gap-1.5">
            <Link href="/admin/login" className="btn rounded-full py-1 text-[14px]">
              <LogIn aria-hidden className="size-3.5" />
              {SANDBOX.login}
            </Link>
            <Link href="/" className="btn rounded-full py-1 text-[14px]">
              <X aria-hidden className="size-3.5" />
              {SANDBOX.exit}
            </Link>
          </span>
        </div>
      </div>
    </>
  );
}
