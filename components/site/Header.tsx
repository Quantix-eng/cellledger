import Image from "next/image";
import Link from "next/link";
import { APP_NAME } from "@/lib/copy";
import { NavPills } from "./NavPills";

export function Header() {
  return (
    <header className="sticky top-0 z-20 h-16 border-b border-rule bg-surface/85 backdrop-blur">
      <div className="mx-auto grid h-full max-w-6xl grid-cols-[1fr_auto_1fr] items-center gap-4 px-5">
        <Link href="/" className="flex items-center gap-2 justify-self-start text-[17px] font-semibold tracking-tight">
          <Image src="/brand/cellledger-logo.png" alt="" width={28} height={28} priority className="size-7" />
          {APP_NAME}
        </Link>
        <NavPills />
        <div className="flex items-center gap-2 justify-self-end text-sm">
          <Link href="/admin" className="btn rounded-full py-1.5">Log in</Link>
        </div>
      </div>
    </header>
  );
}
