// Reads the Cellosaurus "Problematic cell line" comment into "thought to be" / "shown to be".
// Only splits the curators' own sentence: nothing is inferred. When no known pattern matches,
// both sides are null and the page shows the comment as written.

export type Identity = { claimed: string | null; actual: string | null; viaParent: string | null };

const clean = (s: string) =>
  s
    .replace(/\s*\((?:[^()]*(?:PubMed|CCRID|DOI|STR profile)[^()]*)\)/gi, "")
    .replace(/\s+/g, " ")
    .trim();

// "a HeLa derivative" -> "HeLa derivative"; "an Askin tumor" -> "Askin tumor".
const bare = (s: string) => {
  const t = s.replace(/^(?:an?|the)\s+/i, "").replace(/[.;,\s]+$/, "").trim();
  return t ? t[0].toUpperCase() + t.slice(1) : null;
};

export function parseIdentity(comment: string | null | undefined): Identity {
  const none = { claimed: null, actual: null, viaParent: null };
  if (!comment) return none;
  const c = clean(comment);

  // "Parent cell line (MDA-MB-435) has been shown to be a M14 derivative."
  const parent = c.match(/Parent cell line \(([^)]+)\) has been shown to be (an? [^.]+?derivative)/i);
  if (parent) return { claimed: null, actual: bare(parent[2]), viaParent: parent[1] };

  // "Originally thought to be a neuroblastoma cell line but shown to be from an Askin tumor."
  const both = c.match(/Originally thought to be (?:of )?(.+?) but (?:shown|found) to be (?:from )?(.+?)(?:\.|$)/i);
  if (both) return { claimed: bare(both[1]), actual: bare(both[2]), viaParent: null };

  const actual = c.match(/Shown to be (an? [^.]+?derivative)/i)?.[1] ?? null;
  const claimed =
    c.match(/(?:Was )?originally thought to originate from (.+?)(?:\.(?:\s|$)|$)/i)?.[1] ??
    c.match(/(?:Was )?originally thought to be (.+?)(?:\.(?:\s|$)|$)/i)?.[1] ??
    null;
  return { claimed: claimed && bare(claimed), actual: actual && bare(actual), viaParent: null };
}
