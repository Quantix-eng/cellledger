#!/usr/bin/env python3
"""After-the-headlines trend: yearly Europe PMC records that MENTION a contaminated line, per 100,000 records.

    python3 scripts/literature_trend.py            # network, about 60 Europe PMC count queries
    -> public/literature_trend.json  (read by the home page chart)

A mention is not a use: the name can appear in a citation, a critique or a list. The numerator and the
denominator use the same pool (Europe PMC MED + PPR records), so a growing literature does not read as a
growing problem. The current year is marked incomplete. Every query is stored in the output.
"""
import datetime
import json
import sys
import urllib.parse
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from audit_preprints import EPMC, http_get  # noqa: E402  (read-only reuse; that module is not modified)

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "literature_trend.json"
SCHEMA_VERSION = 1
FIRST_YEAR = 2008
POOL = "(SRC:MED OR SRC:PPR)"
# ICLAC v14 Table 1 lines (no authentic stock), facts from data/cell_lines_db.json (Cellosaurus 57.0 evidence,
# PubMed 26116706): both are HeLa derivatives sold as liver lines. HL-7702 is the same accession as L-02; only
# the HL-7702 name is queried ("L-02" has many homonyms), so that series undercounts the line.
LINES = {
    "SMMC-7721": {"ac": "CVCL_0534", "iclac_id": "ICLAC-00554", "claimed": "hepatocellular carcinoma",
                  "actual": "HeLa derivative", "query": '"SMMC-7721"', "label": "SMMC-7721"},
    "HL-7702": {"ac": "CVCL_6926", "iclac_id": "ICLAC-00575", "claimed": "normal fetal liver",
                "actual": "HeLa derivative", "query": '"HL-7702"', "label": "HL-7702 (also known as L-02)"},
}


def hit_count(query):
    d = http_get(EPMC + "/search", {"query": query, "format": "json", "pageSize": 1, "resultType": "idlist"},
                 as_json=True)
    return int(d["hitCount"])


def build(today):
    years = list(range(FIRST_YEAR, today.year + 1))
    jobs = {("_pool", y): f"{POOL} AND PUB_YEAR:{y}" for y in years}
    for name, spec in LINES.items():
        jobs.update({(name, y): f"{spec['query']} AND {POOL} AND PUB_YEAR:{y}" for y in years})
    with ThreadPoolExecutor(6) as ex:
        counts = dict(zip(jobs, ex.map(hit_count, jobs.values())))
    pool = {y: counts[("_pool", y)] for y in years}
    series = []
    for name, spec in LINES.items():
        pts = []
        for y in years:
            n = counts[(name, y)]
            pts.append({"year": y, "mentions": n, "pool": pool[y],
                        "per_100k": round(n / pool[y] * 100_000, 2) if pool[y] else None,
                        "complete": y < today.year})
        series.append({"name": name, "label": spec["label"], "cellosaurus_ac": spec["ac"],
                       "iclac_id": spec["iclac_id"], "iclac_table": 1, "claimed_identity": spec["claimed"],
                       "actual_identity": spec["actual"], "query": spec["query"], "points": pts})
    return {
        "schema_version": SCHEMA_VERSION,
        "measured_on": str(today),
        "source": "Europe PMC REST search, hitCount (https://europepmc.org/RestfulWebService)",
        "meaning": "records whose indexed text mentions the name, per 100,000 records of the same pool and year; "
                   "mentions, not confirmed uses",
        "pool": POOL,
        "incomplete_year": today.year,
        "reference": {"year": 2017, "label": "2017: 32,755 papers found built on misidentified cells",
                      "citation": "Horbach SPJM, Halffman W. The ghosts of HeLa: How cell line misidentification "
                                  "contaminates the scientific literature. PLoS ONE 2017;12(10):e0186281.",
                      "url": "https://doi.org/10.1371/journal.pone.0186281"},
        "queries": {f"{a}|{b}": q for (a, b), q in jobs.items()},
        "series": series,
    }


def main():
    today = datetime.date.today()
    out = build(today)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(out, indent=1) + "\n", encoding="utf-8")
    for s in out["series"]:
        print(s["name"], " ".join(f"{p['year']}:{p['mentions']}({p['per_100k']})" for p in s["points"]), file=sys.stderr)
    print(f"-> {OUT}", file=sys.stderr)


if __name__ == "__main__":
    main()
