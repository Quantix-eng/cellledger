// Pure functions, no browser API: page text reconstruction and Methods extraction.
// methodsFromText mirrors methods_from_text in scripts/audit_preprints.py (PDF_START / PDF_END),
// so the server receives the same blocks the Python `pdf` command would build.
// If the Python rule changes, change it here too (tests: lib/pdf-methods.test.ts).

export type MethodsBlock = { section: "Methods"; text: string; kind: "p" };

export const PDF_LIMITS = { maxBytes: 30 * 1024 * 1024, maxPages: 60 } as const;

const START =
  /^\s*(?:\d+[.)]?\s*)?(materials and methods|methods and materials|methods|experimental procedures|experimental methods|star methods)\s*$/gim;
const END =
  /^\s*(?:\d+[.)]?\s*)?(results|results and discussion|discussion|references|acknowledg(?:e)?ments|conclusions?|data availability)\s*$/gim;

const ws = (s: string) => s.replace(/\s+/g, " ").trim();

export function methodsFromText(text: string): MethodsBlock[] {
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
