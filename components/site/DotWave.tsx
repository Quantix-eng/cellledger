// Decorative dotted ribbon behind the hero. Static SVG, computed once at build time.
// Each row of dots is one <path> of zero-length round-capped segments, which keeps the HTML small.
const W = 1440;
const H = 560;
const ROWS = 15;
const COLS = 190;

function rows() {
  const out: { d: string; w: number; o: number }[] = [];
  for (let r = 0; r < ROWS; r++) {
    const t = r / (ROWS - 1) - 0.5; // -0.5 .. 0.5 across the ribbon
    const edge = 1 - Math.abs(t) * 2; // 1 in the middle of the ribbon, 0 at its edges
    let d = "";
    for (let c = 0; c <= COLS; c++) {
      const x = ((c + (r % 2) * 0.5) / COLS) * W; // stagger rows so dots never line up in columns
      const u = x / W;
      // centre line rises from left to right; the ribbon twists (cos term) so rows cross over
      const centre = H * 0.66 - u * H * 0.36 + Math.sin(u * Math.PI * 2 + 0.5) * 60;
      const spread = 230 * Math.cos(u * Math.PI * 1.5 + 0.7) + 30 * Math.sin(u * 7 + r * 0.45);
      const y = centre + t * spread;
      d += `M${x.toFixed(1)} ${y.toFixed(1)}h0`;
    }
    out.push({ d, w: 1.5 + edge * 1.1, o: 0.3 + edge * 0.5 });
  }
  return out;
}

const PATHS = rows();

export function DotWave({ className = "" }: { className?: string }) {
  return (
    <svg
      aria-hidden
      focusable="false"
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="xMidYMid slice"
      className={`pointer-events-none select-none ${className}`}
    >
      <defs>
        <linearGradient id="dw-color" x1="0" x2={W} y1="0" y2="0" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#9fb1f7" />
          <stop offset="0.55" stopColor="#4361ee" />
          <stop offset="1" stopColor="#8b6cf6" />
        </linearGradient>
        <linearGradient id="dw-fade" x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.18" stopColor="#fff" stopOpacity="1" />
          <stop offset="0.82" stopColor="#fff" stopOpacity="1" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        {/* softens the ribbon behind the title and the check bar */}
        <radialGradient id="dw-hole" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#000" stopOpacity="0.75" />
          <stop offset="1" stopColor="#000" stopOpacity="0" />
        </radialGradient>
        <mask id="dw-mask">
          <rect width={W} height={H} fill="url(#dw-fade)" />
          <ellipse cx={W / 2} cy={H * 0.5} rx={W * 0.3} ry={H * 0.32} fill="url(#dw-hole)" />
        </mask>
      </defs>
      <g mask="url(#dw-mask)" stroke="url(#dw-color)" strokeLinecap="round" fill="none">
        {PATHS.map((p, i) => (
          <path key={i} d={p.d} strokeWidth={p.w} strokeOpacity={p.o} />
        ))}
      </g>
    </svg>
  );
}
