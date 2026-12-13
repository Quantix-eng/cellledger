#!/usr/bin/env python3
"""Score engines v2 and v3 on the blind human labels of data/validation_v3_sample.csv (docs/ENGINE_V3.md).

Both engines are re-run on data/raw/heldout_v3_cache.jsonl, so the sheet never had to say what they decided.
Output: data/validation_metrics_v3.json and a go / no-go line for the switch rule:
  v3 replaces v2 only if its precision is at least v2's and it finds at least as many confirmed uses.
Labels come from a person; this script stops if a row has no usage label (use --partial to preview).
"""
import argparse
import csv
import json
import math
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import build_v3_sample as S  # noqa: E402
import detector as V2  # noqa: E402
import detector_v3 as V3  # noqa: E402

OUT = ROOT / "data" / "validation_metrics_v3.json"


def wilson(k, n, z=1.96):
    if n == 0:
        return None
    p = k / n
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d
    return [round(max(0.0, c - h), 4), round(min(1.0, c + h), 4)]


def rate(k, n):
    return {"k": k, "n": n, "rate": round(k / n, 4) if n else None, "wilson95": wilson(k, n)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--partial", action="store_true", help="score labelled rows only (preview, not published)")
    a = ap.parse_args()
    rows = list(csv.DictReader(S.OUT.open(encoding="utf-8-sig")))
    lab = lambda r: (r[S.USE] or "").strip().lower()
    missing = [r["row_id"] for r in rows if lab(r) not in ("yes", "no", "unsure")]
    if missing and not a.partial:
        sys.exit(f"{len(missing)} rows without a usage label (e.g. {missing[:5]}). Labels come from a person; stop.")
    rows = [r for r in rows if lab(r) in ("yes", "no", "unsure")]
    db = json.loads(S.DB.read_text(encoding="utf-8"))
    d2, d3 = V2.Detector(db), V3.Detector(db)
    recs = {r["id"]: r for r in S.records()}
    cache = {}
    scored = []
    for r in rows:
        rec = recs.get(r["europepmc_id"])
        if rec is None:
            sys.exit(f"paper {r['europepmc_id']} missing from {S.CACHE.name}: cannot score")
        if rec["id"] not in cache:
            cache[rec["id"]] = S.engines(rec, d2, d3)
        c2, c3 = cache[rec["id"]]
        line = r["cell_line"]
        scored.append({
            "row_id": r["row_id"], "label": lab(r), "str_label": (r[S.STR] or "").strip().lower(),
            "general": r["selection"] == "general", "line": line,
            "v2": line in c2, "v3": line in c3,
            "str_v2": line in c2 and "IMPOSSIBLE_STR_CLAIM" in c2[line]["flags"],
            "str_v3": line in c3 and "IMPOSSIBLE_STR_CLAIM" in c3[line]["flags"],
        })

    def precision(eng, subset):
        dec = [s for s in subset if s[eng] and s["label"] != "unsure"]
        tp = sum(s["label"] == "yes" for s in dec)
        out = rate(tp, len(dec))
        out["false_positives"] = len(dec) - tp
        out["false_positives_per_100"] = round(100 * (len(dec) - tp) / len(dec), 1) if dec else None
        return out

    gen = [s for s in scored if s["general"]]
    yes = [s for s in scored if s["label"] == "yes"]
    yes_gen = [s for s in yes if s["general"]]
    str_rate = lambda eng: rate(sum(s["str_label"] == "yes" for s in scored if s[f"str_{eng}"]),
                                sum(s[f"str_{eng}"] and s["str_label"] in ("yes", "no") for s in scored))
    out = {
        "schema_version": 1,
        "computed_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "engines": {"v2": V2.ENGINE_VERSION, "v3": V3.ENGINE_VERSION},
        "source": "data/validation_v3_sample.csv (blind labels, papers fetched after the v3 freeze commit 1cafbc5)",
        "partial_preview": bool(missing),
        "labelling": {"labellers": sorted({r["labeller"].strip() for r in rows if r["labeller"].strip()}),
                      "rows": len(scored), "unsure": sum(s["label"] == "unsure" for s in scored),
                      "caveats": ["One labeller, blind to the engine decisions but not to the cell line name.",
                                  "Recall is relative: share of confirmed uses found among the pairs in the sheet "
                                  "(detections of either engine plus a sample of names both rejected)."]},
        "precision": {"v2_all": precision("v2", scored), "v3_all": precision("v3", scored),
                      "v2_general": precision("v2", gen), "v3_general": precision("v3", gen)},
        "confirmed_uses_found": {"v2_all": rate(sum(s["v2"] for s in yes), len(yes)),
                                 "v3_all": rate(sum(s["v3"] for s in yes), len(yes)),
                                 "v2_general": rate(sum(s["v2"] for s in yes_gen), len(yes_gen)),
                                 "v3_general": rate(sum(s["v3"] for s in yes_gen), len(yes_gen))},
        "disagreements": {
            "v3_only_confirmed": sum(s["v3"] and not s["v2"] and s["label"] == "yes" for s in scored),
            "v3_only_false": sum(s["v3"] and not s["v2"] and s["label"] == "no" for s in scored),
            "v2_only_confirmed": sum(s["v2"] and not s["v3"] and s["label"] == "yes" for s in scored),
            "v2_only_false": sum(s["v2"] and not s["v3"] and s["label"] == "no" for s in scored),
            "missed_by_both_confirmed": sum(not s["v2"] and not s["v3"] and s["label"] == "yes" for s in scored),
        },
        "str_flag_precision": {"v2": str_rate("v2"), "v3": str_rate("v3")},
    }
    p, f = out["precision"], out["confirmed_uses_found"]
    measured = p["v3_all"]["n"] > 0 and p["v2_all"]["n"] > 0 and f["v3_all"]["n"] > 0
    go = measured and p["v3_all"]["rate"] >= p["v2_all"]["rate"] and f["v3_all"]["k"] >= f["v2_all"]["k"]
    out["switch_rule_met"] = go
    if not missing:
        OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    for eng in ("v2", "v3"):
        q = p[f"{eng}_all"]
        print(f"{eng}: precision {q['k']}/{q['n']} {q['wilson95']} | confirmed uses found "
              f"{f[f'{eng}_all']['k']}/{f[f'{eng}_all']['n']} | STR {out['str_flag_precision'][eng]['k']}/"
              f"{out['str_flag_precision'][eng]['n']}")
    print("disagreements:", out["disagreements"])
    print(f"switch rule met: {go}" + ("  (PREVIEW: unlabelled rows remain, nothing written)" if missing else
                                       f"  -> {OUT.relative_to(ROOT)}"))


if __name__ == "__main__":
    main()
