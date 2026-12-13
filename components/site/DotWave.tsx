"use client";

import { useEffect, useRef } from "react";

// Decorative dotted ribbon behind the hero, slowly moving.
// Canvas, not SVG: ~3,000 dots redrawn per frame. Paused when off screen or when the tab is hidden;
// a single still frame when the user prefers reduced motion.
const ROWS = 15;
const COLS = 190;
const STOPS: [number, [number, number, number]][] = [
  [0, [159, 177, 247]],
  [0.55, [67, 97, 238]],
  [1, [139, 108, 246]],
];

function colorAt(u: number) {
  const i = u < STOPS[1][0] ? 0 : 1;
  const [a, ca] = STOPS[i];
  const [b, cb] = STOPS[i + 1];
  const k = (u - a) / (b - a);
  return ca.map((v, j) => Math.round(v + (cb[j] - v) * k)) as [number, number, number];
}

// Precomputed colour per column (the gradient runs left to right).
const COLORS = Array.from({ length: COLS + 1 }, (_, c) => colorAt(c / COLS));

function draw(ctx: CanvasRenderingContext2D, w: number, h: number, time: number) {
  ctx.clearRect(0, 0, w, h);
  const s = time / 1000;
  for (let r = 0; r < ROWS; r++) {
    const t = r / (ROWS - 1) - 0.5;
    const edge = 1 - Math.abs(t) * 2;
    const radius = (0.75 + edge * 0.6) * (w / 1440 + 0.35);
    const rowAlpha = 0.3 + edge * 0.5;
    for (let c = 0; c <= COLS; c++) {
      const u = (c + (r % 2) * 0.5) / COLS;
      const x = u * w;
      const centre = h * 0.66 - u * h * 0.36 + Math.sin(u * Math.PI * 2 + 0.5 + s * 0.22) * h * 0.11;
      const spread =
        h * 0.41 * Math.cos(u * Math.PI * 1.5 + 0.7 + s * 0.17) + h * 0.05 * Math.sin(u * 7 + r * 0.45 + s * 0.5);
      const y = centre + t * spread;
      // fade at the left and right edges, and soften behind the title and the check bar
      const side = Math.min(1, u / 0.18, (1 - u) / 0.18);
      const dx = (u - 0.5) / 0.3;
      const dy = (y / h - 0.5) / 0.32;
      const hole = 1 - 0.75 * Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy));
      const alpha = rowAlpha * side * hole;
      if (alpha < 0.02) continue;
      const [cr, cg, cb] = COLORS[c];
      ctx.fillStyle = `rgba(${cr},${cg},${cb},${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

const WAVE_MASK =
  "radial-gradient(ellipse 62% 58% at 50% 50%, rgba(0,0,0,0.4) 0%, rgba(0,0,0,0.7) 55%, #000 100%)";

export function DotWave({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0;
    let h = 0;
    let frame = 0;
    let visible = true;
    const start = performance.now();

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      draw(ctx, w, h, reduce ? 0 : performance.now() - start);
    };

    const loop = (now: number) => {
      draw(ctx, w, h, now - start);
      frame = requestAnimationFrame(loop);
    };
    const play = () => {
      if (!reduce && visible && !document.hidden && !frame) frame = requestAnimationFrame(loop);
    };
    const pause = () => {
      cancelAnimationFrame(frame);
      frame = 0;
    };

    const ro = new ResizeObserver(resize);
    ro.observe(canvas);
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) play();
      else pause();
    });
    io.observe(canvas);
    const onVis = () => (document.hidden ? pause() : play());
    document.addEventListener("visibilitychange", onVis);

    resize();
    play();
    return () => {
      pause();
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  // Light radial mask: the dots stay full strength at the edges and fade to ~40 % behind the
  // centred title and check bar, so the foreground text keeps its contrast.
  return (
    <canvas
      ref={ref}
      aria-hidden
      className={`pointer-events-none select-none ${className}`}
      style={{ maskImage: WAVE_MASK, WebkitMaskImage: WAVE_MASK }}
    />
  );
}
