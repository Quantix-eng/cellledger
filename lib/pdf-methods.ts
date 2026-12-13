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
// A margin line number may survive next to a heading ("75 2. Materials and Methods", "... Methods 75").
const LN_BEFORE = "(?:\\d{1,4}\\s*)?";
const LN_AFTER = "(?:\\s*\\d{1,4})?"; // pdf.js may glue it: "Materials and methods140"
const START = new RegExp(`^\\s*${LN_BEFORE}(?:\\d+[.)]?\\s*)?(?:${HEAD})\\s*[.:]?${LN_AFTER}\\s*$`, "gim");
const END = new RegExp(`^\\s*${LN_BEFORE}(?:\\d+[.)]?\\s*)?(?:${TAIL})\\s*[.:]?${LN_AFTER}\\s*$`, "gim");

const ws = (s: string) => s.replace(/\s+/g, " ").trim();

const LEAD_DIGITS = /^\s*(\d+)/;
const TRAIL_DIGITS = /(\d+)\s*$/; // may be glued to the text: pdf.js gives "METHODS19", "CO227"

type Option = [value: number, cut: number];

/** Possible line numbers at one edge of a line, longest first (mirror of _edge_options in Python). A number set
 * apart by a space is taken whole; only a number glued to the text ("METHODS19", "CO227") may be split. */
function edgeOptions(line: string, lead: boolean): Option[] {
  const m = (lead ? LEAD_DIGITS : TRAIL_DIGITS).exec(line);
  if (!m) return [];
  const ds = m[1];
  const start = m.index + m[0].indexOf(ds);
  const end = start + ds.length;
  const glued = lead ? end < line.length && !/\s/.test(line[end]) : start > 0 && !/\s/.test(line[start - 1]);
  const sizes = glued ? Array.from({ length: Math.min(4, ds.length) }, (_, i) => Math.min(4, ds.length) - i) : ds.length <= 4 ? [ds.length] : [];
  const out: Option[] = [];
  for (const k of sizes) {
    const v = Number(lead ? ds.slice(0, k) : ds.slice(-k));
    if (v > 0) out.push([v, lead ? start + k : end - k]);
  }
  return out;
}

const follows = (a: number, b: number) => b - a >= 1 && b - a <= 3;

/** A start or restart at v on line i counts only if the next numbered lines continue it, with whole numbers only:
 * pdf.js glues every line number ("affect54") and its last digit must not confirm a page number (mirror of _confirmed). */
function confirmed(options: Option[][], i: number, v: number): boolean {
  let cur = v;
  let seen = 0;
  for (const opts of options.slice(i + 1, i + 6)) {
    const nxt = opts.slice(0, 1).find(([w]) => follows(cur, w));
    if (!nxt) continue;
    cur = nxt[0];
    if (++seen === 2) return true;
  }
  return false;
}

/** Candidate that continues the numbering, per line (mirror of _in_sequence in Python). When none does, a candidate
 * confirmed by the next numbered lines starts or resyncs the sequence: front matter (affiliation marks) can start a
 * false sequence that the real line numbers must be able to take over. */
function inSequence(options: Option[][]): (number | null)[] {
  const chosen: (number | null)[] = options.map(() => null);
  let last: number | null = null;
  options.forEach((opts, i) => {
    const pick =
      opts.find(([v]) => last !== null && follows(last, v)) ?? opts.find(([v]) => confirmed(options, i, v));
    if (pick) {
      last = pick[0];
      chosen[i] = pick[1];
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
