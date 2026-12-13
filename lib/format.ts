const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2026-08-04" or an ISO timestamp -> "4 Aug 2026". Deterministic (no locale, no timezone). */
export function formatDate(iso: string | null | undefined) {
  const m = iso?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return "date unknown";
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}`;
}

/** "2026-12-12T19:19:47+00:00" -> "12 Dec 2026, 19:19 UTC". */
export function formatStamp(iso: string) {
  const t = iso.match(/T(\d{2}:\d{2})/)?.[1];
  return t && /(\+00:00|Z)$/.test(iso) ? `${formatDate(iso)}, ${t} UTC` : formatDate(iso);
}

export const plural = (n: number, one: string, many = one + "s") => `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

// Typos inherited from Cellosaurus comments, fixed for display only: the generated data stays as the source wrote it.
const CELLOSAURUS_TYPOS: [RegExp, string][] = [[/\borigin is unknow\b/g, "origin is unknown"]];

/** Cellosaurus comment text as shown in the UI (and in copied drafts). */
export function cleanCellosaurusText<T extends string | null | undefined>(t: T): T {
  if (!t) return t;
  return CELLOSAURUS_TYPOS.reduce((s, [re, fix]) => s.replace(re, fix), t as string) as T;
}

/** Europe PMC titles can carry inline markup (<i>, <sup>). Shown as plain text, never as HTML. */
export function cleanTitle(t: string | null | undefined) {
  const s = (t ?? "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
  return s || "Untitled preprint";
}
