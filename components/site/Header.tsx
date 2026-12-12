import { Dna } from "lucide-react";
import Link from "next/link";
import { APP_NAME } from "@/lib/copy";
import { NavPills } from "./NavPills";

export function Header({ demoHref }: { demoHref: string }) {
  return (
    <header className="sticky top-0 z-20 h-16 border-b border-rule bg-surface/85 backdrop-blur">
      <div className="mx-auto grid h-full max-w-6xl grid-cols-[1fr_auto_1fr] items-center gap-4 px-5">
        <Link href="/" className="flex items-center gap-2 justify-self-start text-[17px] font-semibold tracking-tight">
          <Dna aria-hidden className="size-5 text-brand" strokeWidth={2} />
          {APP_NAME}
        </Link>
        <NavPills />
        <div className="flex items-center gap-2 justify-self-end text-sm">
          <Link
            href={demoHref}
            className="rounded-full border border-brand/30 bg-brand-soft px-3.5 py-1.5 text-[13px] font-medium text-brand-strong transition-colors hover:border-brand/60"
          >
            View demo
          </Link>
          <Link href="/admin" className="btn rounded-full py-1.5">Log in</Link>
        </div>
      </div>
    </header>
  );
}
