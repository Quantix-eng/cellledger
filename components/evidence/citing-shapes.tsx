// Shapes of the citing-papers fan, shared by the diagram (client) and its legend (server).
// One shape per group, so identity never rests on colour alone.
import type { CitingGroup } from "@/lib/schemas";

type Look = { shape: "diamond" | "triangle" | "circle" | "small"; fill: string; stroke: string; dash?: string; edge: string; edgeW: number };

export function look(group: CitingGroup, confirmed: boolean): Look {
  switch (group) {
    case "same_line":
      return confirmed
        ? { shape: "diamond", fill: "var(--color-sev-critical)", stroke: "var(--color-surface)", edge: "var(--color-sev-critical)", edgeW: 2 }
        : { shape: "diamond", fill: "var(--color-sev-medium-soft)", stroke: "var(--color-sev-medium)", dash: "3 2", edge: "var(--color-sev-medium)", edgeW: 2 };
    case "other_line":
      return { shape: "triangle", fill: "var(--color-sev-medium-soft)", stroke: "var(--color-sev-medium)", edge: "var(--color-rule-strong)", edgeW: 1.5 };
    case "no_listed_line":
      return { shape: "circle", fill: "var(--color-sev-none-soft)", stroke: "var(--color-sev-none)", edge: "var(--color-rule-strong)", edgeW: 1.5 };
    default:
      return { shape: "small", fill: "var(--color-paper)", stroke: "var(--color-muted)", dash: "2 2", edge: "var(--color-rule)", edgeW: 1 };
  }
}

export function Shape({ l, x, y, s = 10 }: { l: Look; x: number; y: number; s?: number }) {
  const common = { fill: l.fill, stroke: l.stroke, strokeWidth: 2, strokeDasharray: l.dash };
  if (l.shape === "diamond") return <path d={`M${x} ${y - s * 1.2}L${x + s * 1.2} ${y}L${x} ${y + s * 1.2}L${x - s * 1.2} ${y}Z`} {...common} />;
  if (l.shape === "triangle") return <path d={`M${x} ${y - s * 1.1}L${x + s * 1.1} ${y + s * 0.8}L${x - s * 1.1} ${y + s * 0.8}Z`} {...common} />;
  return <circle cx={x} cy={y} r={l.shape === "small" ? s * 0.65 : s} {...common} />;
}
