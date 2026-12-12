import type { Metadata } from "next";
import { CellLineCheck } from "@/components/cell-check/CellLineCheck";
import { CELL_CHECK } from "@/lib/copy";

export const metadata: Metadata = {
  title: CELL_CHECK.title,
  description: CELL_CHECK.lead,
};

// Static shell. The register index (/data/cell-lines.json) is loaded once in the browser and every
// result is shown on this page, without navigation.
export default function CellLineCheckPage() {
  return (
    <div className="px-5 pt-14 pb-20 sm:pt-20">
      <header className="mx-auto max-w-2xl text-center">
        <p className="eyebrow text-brand-strong">{CELL_CHECK.eyebrow}</p>
        <h1 className="mt-2 text-4xl font-semibold tracking-tight sm:text-5xl">{CELL_CHECK.title}</h1>
        <p className="mt-4 text-[17px] leading-relaxed text-ink-2">{CELL_CHECK.lead}</p>
      </header>
      <div className="mt-9">
        <CellLineCheck />
      </div>
    </div>
  );
}
