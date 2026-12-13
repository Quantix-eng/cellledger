import Image from "next/image";
import Link from "next/link";
import { APP_NAME } from "@/lib/copy";
import { MobileMenu } from "./MobileMenu";
import { NavPills } from "./NavPills";

export function Header() {
  // Frosted glass: translucent white + strong blur and saturation, a light top highlight and a soft
  // shadow instead of a hard rule. Falls back to an almost opaque bar where backdrop-filter is missing.
  return (
    <header className="sticky top-0 z-20 h-16 border-b border-white/50 bg-surface/90 shadow-[inset_0_1px_0_rgb(255_255_255/0.7),0_1px_0_rgb(28_35_51/0.06),0_8px_24px_-12px_rgb(28_35_51/0.12)] supports-[backdrop-filter]:bg-surface/55 supports-[backdrop-filter]:backdrop-blur-xl supports-[backdrop-filter]:backdrop-saturate-[1.8]">
      <div className="mx-auto grid h-full max-w-6xl grid-cols-[1fr_auto_1fr] items-center gap-4 px-5">
        <Link href="/" className="flex items-center gap-2 justify-self-start text-[18px] font-semibold tracking-tight">
          <Image src="/brand/cellledger-logo.png" alt="" width={28} height={28} priority className="size-7" />
          {APP_NAME}
        </Link>
        <NavPills />
        <div className="flex items-center gap-2 justify-self-end text-sm">
          <Link href="/admin" className="btn hidden rounded-full py-1.5 md:inline-flex">Log in</Link>
          <MobileMenu />
        </div>
      </div>
    </header>
  );
}
