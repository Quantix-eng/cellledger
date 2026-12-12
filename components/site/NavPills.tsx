"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/dashboard", label: "Preprint ledger" },
  { href: "/#check", label: "Check a paper", match: "/" },
  { href: "/cell-check", label: "Cell line check" },
];

export function NavPills() {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="hidden rounded-xl border border-rule bg-paper/80 p-1 md:flex">
      {ITEMS.map((it) => {
        const active = path === (it.match ?? it.href) || (it.href !== "/#check" && path.startsWith(it.href));
        return (
          <Link
            key={it.href}
            href={it.href}
            aria-current={active ? "page" : undefined}
            className={`rounded-lg px-3.5 py-1.5 text-sm transition-colors ${
              active ? "bg-surface text-ink shadow-[0_1px_2px_rgb(28_35_51/0.08)]" : "text-ink-2 hover:text-ink"
            }`}
          >
            {it.label}
          </Link>
        );
      })}
    </nav>
  );
}
