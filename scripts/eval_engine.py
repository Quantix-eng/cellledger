#!/usr/bin/env python3
"""Compare detection engines v2 (scripts/detector.py, frozen) and v3 (scripts/detector_v3.py) on cached papers.

Usage:
  python scripts/eval_engine.py                       # tuning + held-out v2 caches, label check, summary
  python scripts/eval_engine.py --cache PATH [...]    # any methods cache (JSONL with 'blocks')
  python scripts/eval_engine.py --examples 15         # print gained / lost examples (sentences)
  python scripts/eval_engine.py --check               # exit 1 if a human label is contradicted by v3

Output: summary on stdout, full diff in data/raw/eval_engine_diff.json (gitignored).
Data use: the tuning cache and the v2 held-out cache are both DESIGN data for v3 (rules were written while
looking at them). No v3 statistic may come from them: v3 is measured on papers fetched after its freeze commit.
"""
import argparse
import collections
import csv
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import detector as V2  # noqa: E402
import detector_v3 as V3  # noqa: E402

DB = ROOT / "data" / "cell_lines_db.json"
CACHES = [ROOT / "data" / "raw" / "tuning_cache.jsonl", ROOT / "data" / "raw" / "methods_cache.jsonl"]
LABELS = ROOT / "data" / "validation_sample_50.csv"
OUT = ROOT / "data" / "raw" / "eval_engine_diff.json"
USE = "human_label_uses_problematic_line (yes/no/unsure)"
STR = "human_label_str_claim_contradiction (yes/no/na)"


def counted(findings):
    """{cell_line: finding} for findings that count against the paper (severity above info)."""
    return {f["cell_line"]: f for f in findings if f["severity"] not in ("none", "info")}


def snippet(f):
    ev = f["evidence"][0] if f["evidence"] else None
    if not ev:
        return ""
    a, b = ev["match"]
    s = ev["sentence"]
    return s[max(0, a - 110):a] + "[[" + s[a:b] + "]]" + s[b:b + 90]


def load(path):
    with open(path, encoding="utf-8") as fh:
        for line in fh:
            r = json.loads(line)
            if r.get("blocks") or r.get("blocks_v3"):  # blocks_v3: fresh cache, extended Methods headings
                yield r


def run(paths, dets):
    rows = []
    for path in paths:
        for r in load(path):
            f2, s2 = V2.analyse_blocks(r.get("blocks") or [], dets[0])
            f3, s3 = V3.analyse_blocks(r.get("blocks_v3") or r.get("blocks") or [], dets[1])
            rows.append({"id": r["id"], "cache": Path(path).name, "doi": r.get("doi"),
                         "v2": f2, "v3": f3, "rej2": s2["candidates_rejected"], "rej3": s3["candidates_rejected"],
                         "kinds3": s3.get("mention_kinds", {})})
    return rows


def summarise(rows):
    out = {}
    for cache in sorted({r["cache"] for r in rows}):
        rs = [r for r in rows if r["cache"] == cache]
        c = collections.Counter()
        rej2, rej3, kinds = collections.Counter(), collections.Counter(), collections.Counter()
        for r in rs:
            a, b = counted(r["v2"]), counted(r["v3"])
            c["papers"] += 1
            c["papers_flagged_v2"] += bool(a)
            c["papers_flagged_v3"] += bool(b)
            c["findings_v2"] += len(a)
            c["findings_v3"] += len(b)
            c["gained"] += len(set(b) - set(a))
            c["lost"] += len(set(a) - set(b))
            c["str_v2"] += sum("IMPOSSIBLE_STR_CLAIM" in f["flags"] for f in a.values())
            c["str_v3"] += sum("IMPOSSIBLE_STR_CLAIM" in f["flags"] for f in b.values())
            c["acknowledged_v3"] += sum("ACKNOWLEDGED_BY_AUTHORS" in f["flags"] for f in b.values())
            c["severity_changed"] += sum(a[k]["severity"] != b[k]["severity"] for k in set(a) & set(b))
            rej2.update(r["rej2"])
            rej3.update(r["rej3"])
            kinds.update(r["kinds3"])
        rej2.pop("case_or_spelling", None)
        rej3.pop("case_or_spelling", None)
        out[cache] = {"counts": dict(c), "rejected_v2": dict(rej2.most_common()), "rejected_v3": dict(rej3.most_common()),
                      "mention_kinds_v3": dict(kinds)}
    return out


def label_check(rows):
    """Every human label of data/validation_sample_50.csv against v3. Returns (ok, problems)."""
    by_id = {r["id"]: r for r in rows}
    problems, ok = [], 0
    for lab in csv.DictReader(LABELS.open(encoding="utf-8-sig")):
        r = by_id.get(lab["europepmc_id"])
        use = (lab[USE] or "").strip().lower()
        if not r or use not in ("yes", "no"):
            continue
        names = {x.strip() for x in lab["auto_cell_lines"].split(";") if x.strip()}
        names |= {x.strip() for x in lab["name_hits_outside_methods"].replace(";", ",").split(",") if x.strip()}
        matched = (lab["auto_matched_text"] or "").strip()
        v3 = counted(r["v3"])

        def hit(f):
            texts = {e["matched_text"] for e in f["evidence"]} | set(f.get("derived_names", []))
            return f["cell_line"] in names or (matched and matched in texts) or any(
                V3.norm_key(n) in {V3.norm_key(t) for t in texts} for n in names)
        found = [f for f in v3.values() if hit(f)]
        stratum = lab["stratum"][:2]
        if stratum in ("A1", "A2", "B_"):
            want = use == "yes"
            if bool(found) != want:
                problems.append({"sample_id": lab["sample_id"], "stratum": lab["stratum"], "label": use,
                                 "lines": sorted(names), "v3_counted": sorted(v3), "note": lab["human_notes"][:160]})
            else:
                ok += 1
        str_lab = (lab[STR] or "").strip().lower()
        if str_lab == "no" and any("IMPOSSIBLE_STR_CLAIM" in f["flags"] for f in found):
            problems.append({"sample_id": lab["sample_id"], "stratum": "STR", "label": "no STR contradiction",
                             "lines": sorted(names), "v3_counted": sorted(v3), "note": lab["human_notes"][:160]})
    return ok, problems


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", nargs="*", type=Path)
    ap.add_argument("--examples", type=int, default=0)
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args()
    db = json.loads(DB.read_text(encoding="utf-8"))
    dets = (V2.Detector(db), V3.Detector(db))
    paths = args.cache or [p for p in CACHES if p.exists()]
    rows = run(paths, dets)
    summary = summarise(rows)
    for cache, s in summary.items():
        c = s["counts"]
        print(f"== {cache}: {c['papers']} papers with Methods")
        print(f"   papers flagged  v2 {c['papers_flagged_v2']:4d} | v3 {c['papers_flagged_v3']:4d}")
        print(f"   findings        v2 {c['findings_v2']:4d} | v3 {c['findings_v3']:4d}  "
              f"(gained {c['gained']}, lost {c['lost']}, severity changed {c['severity_changed']})")
        print(f"   STR flags       v2 {c['str_v2']:4d} | v3 {c['str_v3']:4d}   acknowledged v3 {c['acknowledged_v3']}")
        print(f"   v3 mention kinds {s['mention_kinds_v3']}")
        print(f"   rejected v2 {s['rejected_v2']}")
        print(f"   rejected v3 {s['rejected_v3']}")
    ok, problems = label_check(rows) if LABELS.exists() else (0, [])
    print(f"== human labels (validation_sample_50.csv): {ok} agree with v3, {len(problems)} contradicted")
    for p in problems:
        print("   ", p)
    diff = []
    for r in rows:
        a, b = counted(r["v2"]), counted(r["v3"])
        for k in sorted(set(a) | set(b)):
            if k in a and k in b and a[k]["severity"] == b[k]["severity"] and \
                    ("IMPOSSIBLE_STR_CLAIM" in a[k]["flags"]) == ("IMPOSSIBLE_STR_CLAIM" in b[k]["flags"]):
                continue
            kind = "gained" if k not in a else "lost" if k not in b else "changed"
            diff.append({"id": r["id"], "cache": r["cache"], "line": k, "kind": kind,
                         "v2": a[k]["severity"] if k in a else None, "v3": b[k]["severity"] if k in b else None,
                         "v3_flags": b[k]["flags"] if k in b else None,
                         "sentence": snippet(b[k] if k in b else a[k])})
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({"summary": summary, "label_problems": problems, "diff": diff},
                              ensure_ascii=False, indent=1), encoding="utf-8")
    if args.examples:
        for kind in ("lost", "gained", "changed"):
            items = [d for d in diff if d["kind"] == kind]
            print(f"== {kind}: {len(items)}")
            for d in items[:args.examples]:
                print(f"   [{d['cache'][:6]} {d['id']}] {d['line']} {d['v2']}->{d['v3']} "
                      f"{[x for x in (d['v3_flags'] or []) if x.isupper() and 'STOCK' not in x and 'REPLACEMENT' not in x]}"
                      f"\n      {d['sentence']}")
    print(f"wrote {OUT.relative_to(ROOT)}")
    if args.check and problems:
        sys.exit(1)


if __name__ == "__main__":
    main()
