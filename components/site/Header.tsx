import { Dna } from "lucide-react";
import Link from "next/link";
import { APP_NAME, KEY_PHRASE } from "@/lib/copy";
import { NavPills } from "./NavPills";

export function KeyPhraseBanner() {
  return (
    <div className="border-b border-brand/10 bg-brand-soft text-[13px] text-ink-2">
      <div className="mx-auto flex max-w-6xl flex-wrap items-baseline justify-center gap-x-2 gap-y-0.5 px-5 py-2 text-center">
        <span className="font-medium text-brand-strong">{KEY_PHRASE}.</span>
        <span>Misidentified cell lines left the news years ago. They are still named in new preprints.</span>
        <Link href="/dashboard" className="link">See the ledger</Link>
      </div>
    </div>
  );
}

export function Header({ demoHref }: { demoHref: string }) {
  return (
    <header className="sticky top-0 z-20 border-b border-rule bg-surface/85 backdrop-blur">
      <div className="mx-auto grid max-w-6xl grid-cols-[1fr_auto_1fr] items-center gap-4 px-5 py-3">
        <Link href="/" className="flex items-center gap-2 justify-self-start text-[17px] font-semibold tracking-tight">
          <Dna aria-hidden className="size-5 text-brand" strokeWidth={2} />
          {APP_NAME}
        </Link>
        <NavPills />
        <div className="flex items-center gap-2 justify-self-end text-sm">
          <Link
            href={demoHref}
            className="rounded-full border border-brand/20 bg-brand-soft px-3 py-1 text-[13px] font-medium text-brand-strong hover:border-brand/40"
          >
            View demo
          </Link>
          <Link href="/admin" className="btn py-1.5">Log in</Link>
        </div>
      </div>
    </header>
  );
}
