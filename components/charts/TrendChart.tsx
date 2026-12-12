"use client";

// Line chart: yearly mentions per 100,000 Europe PMC records, one line per cell line.
// Two series, named at their line ends (no legend needed), one y-axis, the incomplete year dashed and shaded,
// a crosshair tooltip on hover or with the arrow keys. The data table sits next to it (TrendCard).
import { useRef, useState } from "react";
import { TREND } from "@/lib/copy";
import type { TrendFile } from "@/lib/schemas";

// Validated with the dataviz palette checker (light surface #ffffff): CVD ΔE 24.4, normal ΔE 27.7, both >= 3:1.
// Neither is a severity colour.
export const SERIES_COLORS = ["#4361ee", "#00a888"];

const W = 720;
const H = 320;
const M = { l: 46, r: 150, t: 34, b: 34 };
const PW = W - M.l - M.r;
const PH = H - M.t - M.b;

const short = (label: string) => label.replace(" (also known as ", " / ").replace(/\)$/, "");
const fmt = (v: number | null) => (v == null ? "n/a" : v.toFixed(1));

export function TrendChart({ data, measuredOn }: { data: TrendFile; measuredOn: string }) {
  const years = data.series[0].points.map((p) => p.year);
  const y0 = years[0];
  const y1 = years[years.length - 1];
  const max = Math.max(...data.series.flatMap((s) => s.points.map((p) => p.per_100k ?? 0)));
  const step = max > 40 ? 10 : 5;
  const top = Math.ceil((max * 1.08) / step) * step;
  const ticks = Array.from({ length: top / step + 1 }, (_, i) => i * step);
  const x = (yr: number) => M.l + ((yr - y0) / (y1 - y0)) * PW;
  const y = (v: number) => M.t + (1 - v / top) * PH;
  const half = PW / (y1 - y0) / 2;

  const [hover, setHover] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  function onMove(e: React.PointerEvent<SVGRectElement>) {
    const box = svgRef.current?.getBoundingClientRect();
    if (!box) return;
    const px = ((e.clientX - box.left) / box.width) * W;
    const yr = Math.round(y0 + ((px - M.l) / PW) * (y1 - y0));
    setHover(Math.min(y1, Math.max(y0, yr)));
  }
  function onKey(e: React.KeyboardEvent) {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    setHover((h) => Math.min(y1, Math.max(y0, (h ?? y1) + (e.key === "ArrowRight" ? 1 : -1))));
  }

  const ref = data.reference;
  const inc = data.incomplete_year;
  const hx = hover != null ? x(hover) : null;

  return (
    <div className="relative" tabIndex={0} onKeyDown={onKey} onBlur={() => setHover(null)}
      aria-label={`${TREND.title}. Use the left and right arrow keys to read each year.`}>
      <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img"
        aria-label={`${data.series.map((s) => s.name).join(" and ")}: ${TREND.axis}, ${y0} to ${y1}.`}>
        {/* incomplete year band */}
        {inc >= y0 && inc <= y1 && (
          <>
            <rect x={x(inc) - half} y={M.t} width={half} height={PH} fill="var(--color-rule)" opacity={0.45} />
            <text x={x(inc)} y={M.t - 8} textAnchor="end" className="fill-muted text-[11px]">
              {TREND.incomplete(inc, measuredOn)}
            </text>
          </>
        )}
        {/* grid + y axis */}
        {ticks.map((t) => (
          <g key={t}>
            <line x1={M.l} x2={M.l + PW} y1={y(t)} y2={y(t)} stroke="var(--color-rule)" strokeWidth={1} />
            <text x={M.l - 8} y={y(t) + 4} textAnchor="end" className="tnum fill-muted text-[11px]">{t}</text>
          </g>
        ))}
        <text x={M.l} y={M.t - 20} className="fill-muted text-[11px]">{TREND.axis}</text>
        {/* x axis */}
        {years.filter((yr) => yr % 2 === 0 || yr === y1).map((yr) => (
          <text key={yr} x={x(yr)} y={H - 12} textAnchor="middle" className="tnum fill-muted text-[11px]">{yr}</text>
        ))}
        {/* reference year */}
        {ref.year >= y0 && ref.year <= y1 && (
          <>
            <line x1={x(ref.year)} x2={x(ref.year)} y1={M.t} y2={M.t + PH} stroke="var(--color-ink-2)" strokeWidth={1} strokeDasharray="4 3" />
            <text x={x(ref.year) + 6} y={M.t + 12} className="fill-ink-2 text-[11px] font-medium">{ref.label}</text>
          </>
        )}
        {/* series */}
        {data.series.map((s, si) => {
          const color = SERIES_COLORS[si % SERIES_COLORS.length];
          const done = s.points.filter((p) => p.complete && p.per_100k != null);
          const open = s.points.filter((p) => !p.complete && p.per_100k != null);
          const d = done.map((p, i) => `${i ? "L" : "M"}${x(p.year)} ${y(p.per_100k!)}`).join("");
          const last = done[done.length - 1];
          const end = open[open.length - 1] ?? last;
          return (
            <g key={s.name}>
              <path d={d} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              {last && open.map((p) => (
                <g key={p.year}>
                  <line x1={x(last.year)} y1={y(last.per_100k!)} x2={x(p.year)} y2={y(p.per_100k!)} stroke={color} strokeWidth={2} strokeDasharray="4 4" />
                  <circle cx={x(p.year)} cy={y(p.per_100k!)} r={4} fill="var(--color-surface)" stroke={color} strokeWidth={2} />
                </g>
              ))}
              {last && <circle cx={x(last.year)} cy={y(last.per_100k!)} r={4} fill={color} stroke="var(--color-surface)" strokeWidth={2} />}
              {end && (
                <text x={x(end.year) + 10} y={y(end.per_100k!) + 4} className="fill-ink text-[12px] font-medium">
                  {short(s.label)}
                </text>
              )}
            </g>
          );
        })}
        {/* hover layer */}
        {hx != null && hover != null && (
          <g pointerEvents="none">
            <line x1={hx} x2={hx} y1={M.t} y2={M.t + PH} stroke="var(--color-ink-2)" strokeWidth={1} />
            {data.series.map((s, si) => {
              const p = s.points.find((q) => q.year === hover);
              return p?.per_100k != null ? (
                <circle key={s.name} cx={hx} cy={y(p.per_100k)} r={5} fill={SERIES_COLORS[si]} stroke="var(--color-surface)" strokeWidth={2} />
              ) : null;
            })}
          </g>
        )}
        <rect x={M.l - half} y={M.t} width={PW + 2 * half} height={PH} fill="transparent"
          onPointerMove={onMove} onPointerLeave={() => setHover(null)} />
      </svg>

      {hover != null && hx != null && (
        <div role="status" className="pointer-events-none absolute z-10 w-56 rounded-lg border border-rule bg-surface px-3 py-2 text-xs shadow-[var(--shadow-card)]"
          style={{ left: `${(hx / W) * 100}%`, top: 8, transform: hx > W * 0.6 ? "translateX(calc(-100% - 12px))" : "translateX(12px)" }}>
          <p className="font-semibold text-ink">{hover}{hover === inc ? ` (incomplete, to ${measuredOn})` : ""}</p>
          <ul className="mt-1 space-y-1">
            {data.series.map((s, si) => {
              const p = s.points.find((q) => q.year === hover);
              return (
                <li key={s.name} className="flex items-start gap-2">
                  <span aria-hidden className="mt-1 inline-block h-0.5 w-3 shrink-0" style={{ background: SERIES_COLORS[si] }} />
                  <span className="text-ink-2">
                    <span className="font-medium text-ink">{s.name}</span>: {fmt(p?.per_100k ?? null)} per 100,000
                    <span className="block text-muted">{p ? `${p.mentions.toLocaleString("en-US")} of ${p.pool.toLocaleString("en-US")} records` : ""}</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
