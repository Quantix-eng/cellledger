// Pure functions, no browser API: page text reconstruction and Methods extraction.
// methodsFromText mirrors methods_from_text in scripts/audit_preprints.py (PDF_START / PDF_END),
// so the server receives the same blocks the Python `pdf` command would build.
// If the Python rule changes, change it here too (tests: lib/pdf-methods.test.ts).

export type MethodsBlock = { section: "Methods"; text: string; kind: "p" };

export const PDF_LIMITS = { maxBytes: 30 * 1024 * 1024, maxPages: 60 } as const;

// Same lists as _PDF_HEAD / _PDF_TAIL in scripts/audit_preprints.py (widened 2026-12-13 after bioRxiv PDFs
// with "Materials and Protocols" and margin line numbers failed).
const HEAD =
  "materials? (?:and|&) methods|methods (?:and|&) materials?|materials? (?:and|&) protocols|" +
  "methods (?:and|&) protocols|(?:patients|subjects|participants) (?:and|&) methods|methods|" +
  "experimental procedures?|experimental methods|experimental section|methodology|online methods|" +
  "star\\s*\\u2605?\\s*methods";
const TAIL =
  "results|results (?:and|&) discussion|discussion|references|bibliography|acknowledg(?:e)?ments?|" +
  "conclusions?|data availability(?: statement)?|author contributions?|funding|competing interests?|" +
  "conflicts? of interests?|figure legends|supplementary (?:information|materials?|figures?)";
const START = new RegExp(`^\\s*(?:\\d+[.)]?\\s*)?(?:${HEAD})\\s*[.:]?\\s*$`, "gim");
const END = new RegExp(`^\\s*(?:\\d+[.)]?\\s*)?(?:${TAIL})\\s*[.:]?\\s*$`, "gim");

const ws = (s: string) => s.replace(/\s+/g, " ").trim();

const LEAD_DIGITS = /^\s*(\d+)/;
const TRAIL_DIGITS = /(\d+)\s*$/; // may be glued to the text: pdf.js gives "METHODS19", "CO227"

type Option = [value: number, cut: number];

/** Possible line numbers at one edge of a line (mirror of _edge_options in Python). */
function edgeOptions(line: string, lead: boolean): Option[] {
  const m = (lead ? LEAD_DIGITS : TRAIL_DIGITS).exec(line);
  if (!m) return [];
  const ds = m[1];
  const start = m.index + m[0].indexOf(ds);
  const out: Option[] = [];
  for (let k = Math.min(4, ds.length); k >= 1; k--) {
    out.push(lead ? [Number(ds.slice(0, k)), start + k] : [Number(ds.slice(-k)), start + ds.length - k]);
  }
  return out;
}

/** Candidate that continues the numbering, per line (mirror of _in_sequence in Python). */
function inSequence(options: Option[][]): (number | null)[] {
  const chosen: (number | null)[] = options.map(() => null);
  let last: number | null = null;
  options.forEach((opts, i) => {
    for (const [v, cut] of opts) {
      if (last === null || (v - last >= 1 && v - last <= 3) || (v <= 2 && last > 5)) {
        chosen[i] = cut;
        last = v;
        break;
      }
    }
  });
  return chosen;
}

const numbered = (chosen: (number | null)[], total: number) => {
  const k = chosen.filter((c) => c !== null).length;
  return k >= 20 && k >= 0.5 * total;
};

/** Removes margin line numbers when the text is line-numbered (mirror of strip_line_numbers in Python). */
export function stripLineNumbers(text: string): string {
  const lines = text.split("\n");
  const idx = lines.map((l, i) => (l.trim() ? i : -1)).filter((i) => i >= 0);
  const trail = inSequence(idx.map((i) => edgeOptions(lines[i], false)));
  if (numbered(trail, idx.length)) idx.forEach((i, j) => { if (trail[j] !== null) lines[i] = lines[i].slice(0, trail[j]!).trimEnd(); });
  const lead = inSequence(idx.map((i) => edgeOptions(lines[i], true)));
  if (numbered(lead, idx.length)) idx.forEach((i, j) => { if (lead[j] !== null) lines[i] = lines[i].slice(lead[j]!).trimStart(); });
  return lines.join("\n");
}

export function methodsFromText(raw: string): MethodsBlock[] {
  const text = stripLineNumbers(raw);
  const starts = [...text.matchAll(START)];
  if (starts.length === 0) return [];
  const first = starts.length === 1 ? starts[0] : starts[starts.length - 1];
  const s = first.index! + first[0].length;
  END.lastIndex = s;
  const m = END.exec(text);
  END.lastIndex = 0;
  const chunk = text.slice(s, m ? m.index : text.length);
  let paras = chunk.split(/\n\s*\n/).map(ws).filter(Boolean);
  if (paras.length <= 1) paras = [ws(chunk)].filter(Boolean);
  return paras.map((p) => ({ section: "Methods", text: p, kind: "p" }));
}

/** A positioned text fragment, as pdf.js returns it (only the fields used here). */
export type TextItem = { str: string; x: number; y: number; width?: number; height: number; hasEOL?: boolean };

/**
 * Rebuilds the text of one page: a new line when the baseline moves, a blank line (paragraph break)
 * when the vertical gap is clearly larger than the usual line spacing.
 */
export function pageText(items: TextItem[]): string {
  type Line = { y: number; h: number; text: string; end: number | null };
  const lines: Line[] = [];
  let cur: Line | null = null;
  for (const it of items) {
    if (!it.str) {
      // empty fragments only mark an end of line; they must not become empty lines
      if (it.hasEOL && cur) {
        lines.push(cur);
        cur = null;
      }
      continue;
    }
    const sameLine = cur && Math.abs(cur.y - it.y) <= Math.max(2, it.height * 0.4);
    if (!cur || !sameLine) {
      if (cur) lines.push(cur);
      cur = { y: it.y, h: it.height, text: it.str, end: null };
    } else {
      // Fragments on one line are glued unless there is a visible gap between them, so a ligature
      // emitted as its own fragment ("pro" + "fi" + "ling") is not split. Without widths, add a space.
      const gap = cur.end != null ? it.x - cur.end : null;
      const spaced = /\s$/.test(cur.text) || /^\s/.test(it.str);
      const needsSpace = !spaced && (gap == null || gap > it.height * 0.15);
      cur.text += (needsSpace ? " " : "") + it.str;
      cur.h = Math.max(cur.h, it.height);
    }
    cur.end = it.width != null ? it.x + it.width : null;
    if (it.hasEOL) {
      lines.push(cur);
      cur = null;
    }
  }
  if (cur) lines.push(cur);

  const gaps = lines.slice(1).map((l, i) => Math.abs(lines[i].y - l.y)).filter((g) => g > 0);
  const typical = gaps.length ? [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)] : 0;
  let out = "";
  lines.forEach((l, i) => {
    if (i > 0) {
      const gap = Math.abs(lines[i - 1].y - l.y);
      out += typical && gap > typical * 1.6 ? "\n\n" : "\n";
    }
    out += l.text.trimEnd();
  });
  return out;
}

export const wordCount = (blocks: MethodsBlock[]) =>
  blocks.reduce((n, b) => n + (b.text.match(/\S+/g)?.length ?? 0), 0);
