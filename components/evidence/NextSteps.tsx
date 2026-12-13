import { BookOpenText, ExternalLink, FlaskConical, PenLine } from "lucide-react";
import { cellosaurusUrl, europepmcUrl, isCellosaurusAc, NEXT_STEPS, REPORT, selfAuditDraft } from "@/lib/copy";
import type { Finding, Report } from "@/lib/schemas";
import { CopyDraft } from "./CopyDraft";

// One column per reader, so anyone landing here finds their next step without reading the evidence.
export function NextSteps({ rep, counted }: { rep: Report; counted: Finding[] }) {
  const top = counted[0];
  const fullText = rep.europepmc_id ? europepmcUrl(rep.europepmc_id) : rep.url ?? (rep.doi ? `https://doi.org/${rep.doi}` : null);
  const stock = top.authentic_stock ?? [];
  const labBody =
    top.tier === "ACTIONABLE_REPLACEMENT" ? NEXT_STEPS.lab.stock : top.tier === "CRITICAL_NO_STOCK" ? NEXT_STEPS.lab.noStock : NEXT_STEPS.lab.other;

  return (
    <section aria-labelledby="next" className="mt-10">
      <h2 id="next" className="text-lg font-semibold tracking-tight">{REPORT.nextTitle}</h2>
      <div className="mt-4 grid gap-4 md:grid-cols-3">
        <Col icon={<BookOpenText className="size-[18px]" />} title={NEXT_STEPS.reader.title} body={NEXT_STEPS.reader.body}>
          {fullText && (
            <a className="btn" href={fullText}>
              Open the full text <ExternalLink aria-hidden className="size-3.5" />
            </a>
          )}
        </Col>
        <Col icon={<PenLine className="size-[18px]" />} title={NEXT_STEPS.author.title} body={NEXT_STEPS.author.body}>
          <CopyDraft text={selfAuditDraft(rep, counted)} />
        </Col>
        <Col icon={<FlaskConical className="size-[18px]" />} title={NEXT_STEPS.lab.title} body={labBody}>
          {stock.length > 0 && (
            <p className="mb-3 text-sm">
              <span className="text-muted">Authentic stock: </span>
              <span className="font-mono font-medium">{stock.map((s) => `${s.bank} ${s.id}`).join(" · ")}</span>
            </p>
          )}
          <a className="btn" href={cellosaurusUrl(top.ac)}>
            {top.cell_line} {isCellosaurusAc(top.ac) ? "in Cellosaurus" : "in Oste et al. 2024"} <ExternalLink aria-hidden className="size-3.5" />
          </a>
        </Col>
      </div>
    </section>
  );
}

function Col({ icon, title, body, children }: { icon: React.ReactNode; title: string; body: string; children: React.ReactNode }) {
  return (
    <div className="card flex flex-col px-5 py-5">
      <div className="flex items-center gap-2.5">
        <span aria-hidden className="grid size-8 place-items-center rounded-lg bg-brand-soft text-brand">{icon}</span>
        <h3 className="text-[17px] font-semibold">{title}</h3>
      </div>
      <p className="mt-2.5 flex-1 text-sm leading-relaxed text-ink-2">{body}</p>
      <div className="mt-4">{children}</div>
    </div>
  );
}
