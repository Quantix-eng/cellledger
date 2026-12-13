"use client";

import { Braces, FileSearch, FlaskConical, LogIn, Menu, Rows3, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

const ITEMS = [
  { href: "/dashboard", label: "Ledger", icon: Rows3 },
  { href: "/#check", label: "Check a paper", icon: FileSearch },
  { href: "/cell-line-check", label: "Cell line check", icon: FlaskConical },
  { href: "/editors", label: "Editors & API", icon: Braces },
  { href: "/admin", label: "Log in", icon: LogIn },
];

// Menu button for small screens (the pill navigation is hidden below md).
export function MobileMenu() {
  const [open, setOpen] = useState(false);
  const path = usePathname();

  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="md:hidden">
      <button
        type="button"
        aria-label={open ? "Close menu" : "Open menu"}
        aria-expanded={open}
        aria-controls="mobile-menu"
        onClick={() => setOpen((o) => !o)}
        className="btn size-10 justify-center rounded-full p-0"
      >
        {open ? <X aria-hidden className="size-5" /> : <Menu aria-hidden className="size-5" />}
      </button>
      {open && (
        <nav
          id="mobile-menu"
          aria-label="Main"
          className="absolute inset-x-3 top-[calc(100%+0.5rem)] rounded-2xl border border-rule bg-surface p-2 shadow-xl"
        >
          <ul>
            {ITEMS.map(({ href, label, icon: Icon }) => (
              <li key={href}>
                <Link href={href} onClick={() => setOpen(false)} className="flex items-center gap-3 rounded-xl px-3 py-3 text-[17px] text-ink hover:bg-ink/[0.04]">
                  <Icon aria-hidden className="size-5 text-brand" />
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </div>
  );
}
