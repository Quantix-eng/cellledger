// The one-click demo cases (CLAUDE.md section 5). They come from meta.demo_candidates,
// chosen by the scan from real preprints. A missing case is hidden, never faked.
import type { ReportsFile } from "./schemas";

export type Demo = { key: string; label: string; hint: string; id: string };

const DEMOS: { key: string; label: string; hint: string }[] = [
  { key: "l02_or_smmc7721", label: "Table 1 line", hint: "L-02 or SMMC-7721, no authentic stock" },
  { key: "table2_bt20", label: "Table 2 line", hint: "BT-20, an authentic stock exists" },
  { key: "false_positive_avoided", label: "Not counted", hint: "line named only to criticise or exclude it" },
  { key: "clean_paper", label: "Clean paper", hint: "nothing flagged in Methods" },
];

export function demoCases(data: ReportsFile): Demo[] {
  const ids = new Set(data.reports.map((r) => r.id));
  return DEMOS.flatMap((d) => {
    const id = data.meta.demo_candidates[d.key];
    return id && ids.has(id) ? [{ ...d, id }] : [];
  });
}

export function demoHref(data: ReportsFile | null): string {
  if (!data) return "/#examples";
  const c = data.meta.demo_candidates;
  const id = c.l02_or_smmc7721 ?? c.table2_bt20;
  return id ? `/report/${encodeURIComponent(id)}` : "/#examples";
}
