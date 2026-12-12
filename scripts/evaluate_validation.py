#!/usr/bin/env python3
"""Precision and miss counts from the human-labelled validation sample.

Input : data/validation_sample_50.csv (labels filled by a person, never by an agent)
        public/reports.json             (denominator of the general sample: papers with readable Methods)
Output: data/validation_metrics.json    (read by `audit_preprints.py scan` into meta.honesty)

Every rate comes with a Wilson 95% interval. Strata are kept apart: A1 is the general sample (unbiased),
A2 comes from searches by line name (biased towards those names), B and C are miss checks.
"""
import csv
import json
import math
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SAMPLE = ROOT / "data" / "validation_sample_50.csv"
REPORTS = ROOT / "public" / "reports.json"
OUT = ROOT / "data" / "validation_metrics.json"
USE = "human_label_uses_problematic_line (yes/no/unsure)"
STR = "human_label_str_claim_contradiction (yes/no/na)"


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
    rows = list(csv.DictReader(SAMPLE.open(encoding="utf-8-sig")))
    unlabelled = [r["sample_id"] for r in rows if (r[USE] or "").strip().lower() not in ("yes", "no", "unsure")]
    if unlabelled:
        sys.exit(f"Rows without a usage label: {unlabelled}. Labels come from a person; stop.")
    lab = lambda r: r[USE].strip().lower()
    by = lambda s: [r for r in rows if r["stratum"].startswith(s)]
    A1, A2, B, C = by("A1"), by("A2"), by("B"), by("C")
    det = A1 + A2
    unsure = sum(lab(r) == "unsure" for r in det)

    def precision(rs):
        dec = [r for r in rs if lab(r) != "unsure"]
        tp = sum(lab(r) == "yes" for r in dec)
        out = rate(tp, len(dec))
        out["false_positives"] = len(dec) - tp
        out["false_positives_per_100"] = round(100 * (len(dec) - tp) / len(dec), 1) if dec else None
        return out

    str_rows = [r for r in rows if "IMPOSSIBLE_STR_CLAIM" in r["auto_flags"]]
    str_yes = sum(r[STR].strip().lower() == "yes" for r in str_rows)

    meta = json.loads(REPORTS.read_text(encoding="utf-8"))["meta"]
    n_general = meta["concept_stats"]["papers_with_readable_methods"]
    # A1 holds every detection of the general sample (a census, not a draw): check it before using it as such.
    census = len(A1) == meta["concept_stats"]["measures"]["any_flagged_line"]["papers"]
    t1_conf = sum(lab(r) == "yes" and "CRITICAL_NO_STOCK" in r["auto_flags"] for r in A1)
    any_conf = sum(lab(r) == "yes" for r in A1)

    fp = [{"sample_id": r["sample_id"], "stratum": r["stratum"], "line": r["auto_cell_lines"],
           "matched": r["auto_matched_text"], "evidence": r["auto_evidence_type"], "note": r["human_notes"]}
          for r in det if lab(r) == "no"]
    fn = [{"sample_id": r["sample_id"], "stratum": r["stratum"], "line": r["name_hits_outside_methods"],
           "note": r["human_notes"]} for r in B + C if lab(r) == "yes"]

    out = {
        "schema_version": 1,
        "computed_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "engine_version": meta.get("engine_version"),
        "source": "data/validation_sample_50.csv (held-out papers only, rules frozen in commit 9ff0f42)",
        "labelling": {
            "labellers": sorted({r["labeller"].strip() for r in rows if r["labeller"].strip()}),
            "rows": len(rows),
            "caveats": [
                "One labeller, a team member, who saw the automatic output (not blind).",
                "Some rows were judged from the detected sentence when the full text was not reachable "
                "(noted in human_notes).",
                "The question asked is 'does the paper use the named line as experimental material', "
                "not 'was the stock really contaminated'.",
            ],
        },
        "detection_precision": {
            "all_detections_A1_A2": precision(det),
            "general_sample_A1": precision(A1),
            "targeted_search_A2": precision(A2),
            "unsure_excluded": unsure,
        },
        "str_contradiction_precision": rate(str_yes, len(str_rows)),
        "misses": {
            "B_name_outside_methods_not_flagged": rate(sum(lab(r) == "yes" for r in B), len(B)),
            "C_no_hit_control": rate(sum(lab(r) == "yes" for r in C), len(C)),
            "recall_note": "Recall is not measured: B and C are small miss checks, not a random sample of all "
                           "real uses.",
        },
        "general_sample_confirmed": {
            "denominator": n_general,
            "denominator_note": "general-sample papers with a readable Methods section",
            "a1_is_census_of_general_detections": census,
            "any_problematic_line_used": dict(rate(any_conf, n_general),
                                              papers_per_confirmed_case=round(n_general / any_conf, 1) if any_conf else None),
            "table1_line_used": dict(rate(t1_conf, n_general),
                                     papers_per_confirmed_case=round(n_general / t1_conf, 1) if t1_conf else None),
        },
        "false_positives": fp,
        "false_negatives": fn,
    }
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    p = out["detection_precision"]
    print(f"precision A1+A2 {p['all_detections_A1_A2']['k']}/{p['all_detections_A1_A2']['n']} "
          f"{p['all_detections_A1_A2']['wilson95']} | A1 {p['general_sample_A1']['k']}/{p['general_sample_A1']['n']} "
          f"{p['general_sample_A1']['wilson95']} | A2 {p['targeted_search_A2']['k']}/{p['targeted_search_A2']['n']}")
    print(f"STR {str_yes}/{len(str_rows)} | B misses {out['misses']['B_name_outside_methods_not_flagged']['k']}/{len(B)}"
          f" | C misses {out['misses']['C_no_hit_control']['k']}/{len(C)}")
    g = out["general_sample_confirmed"]
    print(f"confirmed in general sample: any {any_conf}/{n_general} {g['any_problematic_line_used']['wilson95']}, "
          f"Table 1 {t1_conf}/{n_general} {g['table1_line_used']['wilson95']} (census={census})")
    print(f"wrote {OUT.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
