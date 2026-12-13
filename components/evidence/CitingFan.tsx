"use client";

// Fan diagram: the report in the centre, the papers citing it on an arc above.
// Identity is never colour alone: each group has its own shape, and the legend names it.
import { useState } from "react";
import { CITING } from "@/lib/copy";
import type { CitingPaper } from "@/lib/schemas";
import { look, Shape } from "./citing-shapes";

const W = 640;
const H = 262;
const CX = W / 2;
const CY = 214;
const RX = 270;
const RY = 168;

const href = (c: CitingPaper) => c.europepmc_url ?? (c.doi ? `https://doi.org/${c.doi}` : c.openalex_id ?? undefined);
const isConfirmed = (c: CitingPaper) => c.lines.some((x) => x.review === "confirmed");

function describe(c: CitingPaper) {
  const g = CITING.group[c.group].label;
  const review = c.group === "same_line" ? ` · ${CITING.review[c.lines[0]?.review ?? "pending"]}` : "";
  const lines = c.lines.length ? ` (${c.lines.map((x) => x.cell_line).join(", ")})` : "";
  return `${g}${lines}${review}${c.reason && c.group === "not_read" ? ` · ${c.reason}` : ""}`;
}

/** n points spread at equal distances along the upper elliptical arc (equal angles would crowd its two ends). */
function arcPositions(n: number) {
  const from = (166 * Math.PI) / 180;
  const to = (14 * Math.PI) / 180;
  const at = (t: number) => ({ x: CX + RX * Math.cos(t), y: CY - RY * Math.sin(t) });
  if (n <= 1) return [{ x: CX, y: CY - RY }];
  const STEPS = 600;
  const samples = [at(from)];
  const len = [0];
  for (let k = 1; k <= STEPS; k++) {
    const p = at(from + ((to - from) * k) / STEPS);
    const q = samples[k - 1];
    samples.push(p);
    len.push(len[k - 1] + Math.hypot(p.x - q.x, p.y - q.y));
  }
  const total = len[STEPS];
  const out: { x: number; y: number }[] = [];
  let k = 0;
  for (let i = 0; i < n; i++) {
    const target = (total * i) / (n - 1);
    while (k < STEPS && len[k + 1] < target) k++;
    const p = samples[Math.min(k + 1, STEPS)];
    // Rounded: Math.sin/cos may differ in the last digit between server and browser (hydration).
    out.push({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 });
  }
  return out;
}

export function CitingFan({ items }: { items: CitingPaper[] }) {
  const [active, setActive] = useState<number | null>(null);
  const n = items.length;
  const arc = arcPositions(n);
  const pts = items.map((c, i) => ({ ...arc[i], c }));
  const a = active != null ? pts[active] : null;
  const size = n > 40 ? 6 : n > 28 ? 7 : n > 20 ? 8 : 10;

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="group" aria-label={`${n} citing papers around this report`}>
        {pts.map(({ x, y, c }, i) => {
          const l = look(c.group, isConfirmed(c));
          return <line key={`e${i}`} x1={CX} y1={CY} x2={x} y2={y} stroke={l.edge} strokeWidth={active === i ? l.edgeW + 1 : l.edgeW} />;
        })}
        <circle cx={CX} cy={CY} r={15} fill="var(--color-brand)" stroke="var(--color-surface)" strokeWidth={3} />
        <text x={CX} y={CY + 36} textAnchor="middle" className="fill-ink text-[14px] font-semibold">{CITING.center}</text>
        {pts.map(({ x, y, c }, i) => {
          const l = look(c.group, isConfirmed(c));
          const link = href(c);
          const body = (
            <g
              onMouseEnter={() => setActive(i)}
              onMouseLeave={() => setActive(null)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
              className="cursor-pointer outline-none"
            >
              <circle cx={x} cy={y} r={size + 8} fill="transparent" />
              {active === i && <circle cx={x} cy={y} r={size + 6} fill="none" stroke="var(--color-brand)" strokeWidth={2} />}
              <Shape l={l} x={x} y={y} s={size} />
            </g>
          );
          return link ? (
            <a key={`n${i}`} href={link} target="_blank" rel="noopener noreferrer" aria-label={`${c.title ?? "Untitled"} (${c.year ?? "year unknown"}): ${describe(c)}`}>
              {body}
            </a>
          ) : (
            <g key={`n${i}`} tabIndex={0} aria-label={`${c.title ?? "Untitled"}: ${describe(c)}`}>{body}</g>
          );
        })}
      </svg>
      {a && (
        <div
          role="tooltip"
          className="pointer-events-none absolute z-10 w-64 -translate-x-1/2 rounded-lg border border-rule bg-surface px-3 py-2 text-xs shadow-[var(--shadow-card)]"
          style={{ left: `${(a.x / W) * 100}%`, top: `calc(${(a.y / H) * 100}% + 18px)` }}
        >
          <p className="font-medium text-ink">{a.c.title ?? "Untitled"}</p>
          <p className="mt-0.5 text-muted">{a.c.year ?? "Year unknown"} · {describe(a.c)}</p>
        </div>
      )}
    </div>
  );
}

/** The centre node alone, for a report nobody cites yet. */
export function LoneNode({ text, note }: { text: string; note: string }) {
  return (
    <div className="flex items-center gap-4">
      <svg viewBox="0 0 40 40" className="size-10 shrink-0" aria-hidden>
        <circle cx={20} cy={20} r={14} fill="var(--color-brand)" stroke="var(--color-surface)" strokeWidth={3} />
      </svg>
      <div>
        <p className="text-[15px] font-medium text-ink">{text}</p>
        <p className="mt-0.5 text-sm text-muted">{note}</p>
      </div>
    </div>
  );
}
