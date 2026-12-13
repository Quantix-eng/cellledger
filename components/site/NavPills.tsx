"use client";

import { Braces, FileSearch, FlaskConical, Rows3, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef, useState } from "react";

const ITEMS: { href: string; label: string; icon: LucideIcon; active: (p: string) => boolean }[] = [
  { href: "/dashboard", label: "Ledger", icon: Rows3, active: (p) => p.startsWith("/dashboard") || p.startsWith("/report") },
  { href: "/#check", label: "Check a paper", icon: FileSearch, active: (p) => p === "/" },
  { href: "/cell-line-check", label: "Cell line check", icon: FlaskConical, active: (p) => p.startsWith("/cell-line-check") },
  { href: "/editors", label: "Editors & API", icon: Braces, active: (p) => p.startsWith("/editors") },
];

// Segmented control: a white "thumb" slides under the active tab, and follows the pointer on hover.
export function NavPills() {
  const path = usePathname();
  const activeIndex = ITEMS.findIndex((it) => it.active(path));
  const [hover, setHover] = useState<number | null>(null);
  const [thumb, setThumb] = useState<{ left: number; width: number } | null>(null);
  const refs = useRef<(HTMLAnchorElement | null)[]>([]);

  const target = hover ?? (activeIndex >= 0 ? activeIndex : null);

  useLayoutEffect(() => {
    const el = target != null ? refs.current[target] : null;
    setThumb(el ? { left: el.offsetLeft, width: el.offsetWidth } : null);
  }, [target]);

  return (
    <nav
      aria-label="Main"
      onMouseLeave={() => setHover(null)}
      className="relative hidden items-center rounded-full border border-white/60 bg-ink/[0.04] p-1 shadow-[inset_0_1px_2px_rgb(28_35_51/0.06)] md:flex"
    >
      {thumb && (
        <span
          aria-hidden
          className="absolute top-1 bottom-1 rounded-full border border-white/80 bg-surface/85 shadow-[0_1px_3px_rgb(28_35_51/0.12)] transition-all duration-300 ease-out"
          style={{ left: thumb.left, width: thumb.width }}
        />
      )}
      {ITEMS.map((it, i) => {
        const Icon = it.icon;
        const on = i === activeIndex;
        return (
          <Link
            key={it.href}
            ref={(el) => {
              refs.current[i] = el;
            }}
            href={it.href}
            onMouseEnter={() => setHover(i)}
            onFocus={() => setHover(i)}
            onBlur={() => setHover(null)}
            aria-current={on ? "page" : undefined}
            className={`relative z-10 flex items-center gap-2 rounded-full px-4 py-1.5 text-sm transition-colors ${
              on ? "font-medium text-ink" : "text-ink-2 hover:text-ink"
            }`}
          >
            <Icon aria-hidden className={`size-4 ${on ? "text-brand" : "text-muted"}`} />
            {it.label}
          </Link>
        );
      })}
    </nav>
  );
}
