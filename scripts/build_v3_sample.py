#!/usr/bin/env python3
"""Blind labelling sheet for the engine v3 measurement (docs/ENGINE_V3.md, section 5).

Input : data/raw/heldout_v3_cache.jsonl (scripts/fetch_heldout_v3.py, papers fetched after the v3 freeze)
Output: data/validation_v3_sample.csv  (labels are filled by a person, never by an agent)

One row per (paper, cell line) pair, from:
  D  every pair counted by v2 OR v3 in the general sample, plus a random subset of targeted-search pairs
  R  a random subset of pairs whose name appears in Methods but that neither engine counts (miss check)
The sheet is blind: it never says which engine accepted the pair, or whether a pair is D or R. Rows are shuffled.
scripts/evaluate_v3.py recomputes both engines on the same cache to score the labels.
"""
import argparse
import collections
import csv
import json
import random
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import detector as V2  # noqa: E402
import detector_v3 as V3  # noqa: E402

CACHE = ROOT / "data" / "raw" / "heldout_v3_cache.jsonl"
DB = ROOT / "data" / "cell_lines_db.json"
OUT = ROOT / "data" / "validation_v3_sample.csv"
USE = "human_label_uses_line (yes/no/unsure)"
STR = "human_label_str_contradiction (yes/no/na)"
HEADER = ["row_id", "europepmc_id", "pmcid", "doi", "paper_url", "title", "selection", "cell_line", "ac",
          "written_in_paper", "methods_excerpt", "authentication_sentences", USE, STR, "human_notes", "labeller"]
TIERS_CHECKED = {"CRITICAL_NO_STOCK", "ACTIONABLE_REPLACEMENT", "NON_VERIFIABLE"}
AUTH = re.compile(r"\bSTR\b|short[- ]tandem|authenticat|fingerprint|genotyp|identity (?:was|were) (?:confirmed|verified)",
                  re.I)


def counted(findings):
    return {f["cell_line"]: f for f in findings if f["severity"] not in ("none", "info")}


def records():
    with CACHE.open(encoding="utf-8") as fh:
        for line in fh:
            r = json.loads(line)
            if r.get("blocks") or r.get("blocks_v3"):
                yield r


def engines(r, d2, d3):
    f2, _ = V2.analyse_blocks(r.get("blocks") or [], d2)
    f3, _ = V3.analyse_blocks(r.get("blocks_v3") or r.get("blocks") or [], d3)
    return counted(f2), counted(f3)


def sentences(r):
    out = []
    for b in r.get("blocks_v3") or r.get("blocks") or []:
        t = V3.norm_text(b["text"])
        out += V3.split_sentences(t) if b["kind"] == "p" else [t]
    return out


def name_mentions(sents, d3):
    """{cell_line name: (sentence index, matched text, ac)} for the first candidate span of each line, judged or not."""
    out = {}
    for k, s in enumerate(sents):
        for c in d3.candidates(s):
            refs = [x for x in c["refs"] if x["mode"] == "normal" or c["span"] == V3.norm_text(x["text"])]
            if not refs or (c["span"] in V3.STRICT_STOP):
                continue
            ents = sorted({x["ac"] for x in refs}, key=lambda ac: -V3.SEVERITY_ORDER.index(
                V3.tier_base(d3.entries[ac]["tier"])))
            e = d3.entries[ents[0]]
            out.setdefault(e["name"], (k, c["span"], e["ac"], e["tier"]))
    return out


def excerpt(sents, k, span):
    text = " ".join(sents[max(0, k - 1):k + 2])
    return text.replace(span, f"«{span}»", 1)[:1200]


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--seed", type=int, default=13122026)
    p.add_argument("--targeted", type=int, default=20, help="random targeted-search pairs to include")
    p.add_argument("--misses", type=int, default=15, help="random pairs rejected by both engines")
    a = p.parse_args()
    if OUT.exists():
        with OUT.open(encoding="utf-8-sig") as fh:
            if any((row.get("labeller") or "").strip() or (row.get(USE) or "").strip() for row in csv.DictReader(fh)):
                sys.exit(f"{OUT.name} already holds human labels: not overwritten.")
    rnd = random.Random(a.seed)
    db = json.loads(DB.read_text(encoding="utf-8"))
    d2, d3 = V2.Detector(db), V3.Detector(db)
    table1 = {e["name"] for e in db["cell_lines"] if e["tier"] == "CRITICAL_NO_STOCK"}
    pools = collections.defaultdict(list)
    for r in records():
        c2, c3 = engines(r, d2, d3)
        sents = sentences(r)
        names = name_mentions(sents, d3)
        general = r.get("selection") == "general"
        for line in sorted(set(c2) | set(c3)):
            f = c3.get(line) or c2[line]
            ev = f["evidence"][0] if f["evidence"] else None
            if line in names:
                k, span, ac, _ = names[line]
            else:  # RRID-only or alias outside the candidate list: quote the engine sentence
                k, span, ac = None, ev["matched_text"] if ev else line, f["ac"]
            pools["D_general" if general else "D_targeted"].append((r, line, ac, span, k, sents))
        for line, (k, span, ac, tier) in names.items():
            if line in c2 or line in c3 or tier not in TIERS_CHECKED:
                continue
            if len(V3.norm_key(span)) < 3:
                continue
            pools["R"].append((r, line, ac, span, k, sents))
    chosen = list(pools["D_general"])
    chosen += rnd.sample(pools["D_targeted"], min(a.targeted, len(pools["D_targeted"])))
    chosen += rnd.sample(pools["R"], min(a.misses, len(pools["R"])))
    rnd.shuffle(chosen)
    with OUT.open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(HEADER)
        for i, (r, line, ac, span, k, sents) in enumerate(chosen, 1):
            if k is None:
                k = next((j for j, s in enumerate(sents) if span and span in s), 0)
            # authentication sentences are shown for every ICLAC Table 1 line, whatever the engines decided
            auth = " | ".join(s[:300] for s in sents if AUTH.search(s))[:900] if line in table1 else ""
            w.writerow([i, r["id"], r.get("pmcid") or "", r.get("doi") or "",
                        f"https://doi.org/{r['doi']}" if r.get("doi") else f"https://europepmc.org/article/{r.get('source', 'MED')}/{r['id']}",
                        (r.get("title") or "")[:200], "general" if r.get("selection") == "general" else "targeted search",
                        line, ac, span, excerpt(sents, k, span) if sents else "", auth, "", "", "", ""])
    print(f"pools: { {k: len(v) for k, v in pools.items()} }")
    print(f"wrote {len(chosen)} rows -> {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
