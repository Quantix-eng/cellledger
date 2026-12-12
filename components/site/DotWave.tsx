// Decorative dotted ribbon behind the hero. Static SVG, computed once at build time.
// Each row of dots is one <path> of zero-length round-capped segments, which keeps the HTML small.
const W = 1440;
const H = 560;
const ROWS = 26;
const COLS = 120;

function rows() {
  const out: { d: string; w: number; o: number }[] = [];
  for (let r = 0; r < ROWS; r++) {
    const t = r / (ROWS - 1) - 0.5; // -0.5 .. 0.5 across the ribbon
    let d = "";
    for (let c = 0; c <= COLS; c++) {
      const x = (c / COLS) * W;
      const u = x / W;
      // centre line rises from left to right; the ribbon twists (cos term) so rows cross over
      const centre = H * 0.62 - u * H * 0.3 + Math.sin(u * Math.PI * 2.1 + 0.6) * 70;
      const spread = 150 * Math.cos(u * Math.PI * 1.6 + 0.9) + 20 * Math.sin(u * 9 + r * 0.3);
      const y = centre + t * spread;
      d += `M${x.toFixed(1)} ${y.toFixed(1)}h0`;
    }
    out.push({ d, w: 1.6 + (1 - Math.abs(t) * 2) * 1.2, o: 0.35 + (1 - Math.abs(t) * 2) * 0.45 });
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
        <mask id="dw-mask">
          <rect width={W} height={H} fill="url(#dw-fade)" />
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
