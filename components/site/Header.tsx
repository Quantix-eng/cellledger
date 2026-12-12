import Link from "next/link";
import { APP_NAME, KEY_PHRASE } from "@/lib/copy";

export function KeyPhraseBanner() {
  return (
    <div className="border-b border-rule bg-ink text-paper">
      <div className="mx-auto flex max-w-6xl flex-wrap items-baseline gap-x-3 gap-y-1 px-5 py-2 text-[13px]">
        <span className="font-serif italic">{KEY_PHRASE}.</span>
        <span className="text-paper/75">
          Misidentified cell lines left the news years ago. They are still named in new preprints.
        </span>
        <Link href="/dashboard" className="text-paper/90 underline decoration-paper/40 underline-offset-2 hover:decoration-paper">
          See the ledger
        </Link>
      </div>
    </div>
  );
}

export function Header({ demoHref }: { demoHref: string | null }) {
  return (
    <header className="border-b border-rule">
      <div className="mx-auto flex max-w-6xl items-center gap-8 px-5 py-4">
        <Link href="/" className="font-serif text-xl tracking-tight">
          {APP_NAME}
        </Link>
        <nav aria-label="Main" className="hidden gap-6 text-sm text-ink-2 sm:flex">
          <Link href="/dashboard" className="hover:text-ink">Ledger</Link>
          <Link href="/cell-check" className="hover:text-ink">Cell line check</Link>
          <Link href="/methodology" className="hover:text-ink">Method &amp; limits</Link>
        </nav>
        <div className="ml-auto flex items-center gap-2 text-sm">
          {demoHref && (
            <Link href={demoHref} className="rounded-md px-3 py-1.5 text-ink-2 hover:bg-rule/60 hover:text-ink">
              View demo
            </Link>
          )}
          <Link href="/admin" className="rounded-md border border-rule-strong px-3 py-1.5 hover:border-ink">
            Log in
          </Link>
        </div>
      </div>
    </header>
  );
}
