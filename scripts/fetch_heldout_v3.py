#!/usr/bin/env python3
"""Fresh held-out papers for measuring engine v3 against v2 (docs/ENGINE_V3.md).

Run ONLY after the v3 freeze commit: no paper fetched here may have been seen while writing the v3 rules.
Papers already in the tuning set or the v2 held-out set are excluded.

Sampling (seeded, reproducible from the ids written to data/heldout_v3_ids.json):
  general   : for each month from 2025-01, two random publication days; up to --per-day random open-access
              journal articles with full text and wet-lab words ("cell line", "cell culture"...) per day.
              Uniform over days, unlike the v2 sample (first results by relevance).
  preprints : one random day per month, up to --per-day-preprints bioRxiv/medRxiv preprints with full text.
  targeted  : up to --per-target random papers among the first 100 that name one of TARGETS (detection-rich
              stratum, biased towards those names; never used for a rate).
Full text: NCBI PMC JATS XML when a PMCID exists (fast), else Europe PMC. Both extractions are stored:
'blocks' (v2 Methods headings) and 'blocks_v3' (adds "Experimental" and "Protocol" headings).

Output: data/raw/heldout_v3_cache.jsonl (gitignored), data/heldout_v3_ids.json (ids only, committed).
"""
import argparse
import calendar
import datetime
import json
import random
import sys
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import audit_preprints as ap  # noqa: E402

OUT = ROOT / "data" / "raw" / "heldout_v3_cache.jsonl"
IDS = ROOT / "data" / "heldout_v3_ids.json"
TARGETS = ["SMMC-7721", "L-02", "HL-7702", "BEL-7402", "BGC-823", "MGC-803", "HEp-2", "KB cells", "U-87 MG",
           "MDA-MB-435", "BT-20", "Chang liver", "QGY-7703", "U-937", "Intestine 407"]


def seen_ids():
    ids = set()
    for p in (ap.CACHE_PATH, ap.TUNING_PATH, OUT):
        if p.exists():
            ids |= {json.loads(line)["id"] for line in p.open(encoding="utf-8")}
    t = ROOT / "data" / "tuning_ids.json"
    if t.exists():
        ids |= set(json.loads(t.read_text(encoding="utf-8"))["ids"])
    return ids


def months(start, today):
    y, m = start.year, start.month
    while (y, m) <= (today.year, today.month):
        last = calendar.monthrange(y, m)[1]
        yield y, m, (min(last, today.day - 1) if (y, m) == (today.year, today.month) else last)
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)


def search(query, n=100):
    try:
        return ap.epmc_search(query, n, page=n)
    except ap.ApiError as e:
        print(f"[search] failed ({e.status}): {query[:80]}", file=sys.stderr)
        return []


def fetch(meta):
    """NCBI PMC first (PMCID), else Europe PMC. Record with both extractions."""
    xml, source = None, None
    if meta.get("pmcid"):
        try:
            xml = ap.http_get(ap.NCBI_EFETCH, {"db": "pmc", "id": meta["pmcid"], "rettype": "xml", "retmode": "xml",
                                               "tool": "cellledger"}, retries=2, timeout=30)
            source = "NCBI PMC"
        except ap.ApiError:
            xml = None
    if xml is None and meta.get("ft_id"):
        try:
            xml = ap.http_get(f"{ap.EPMC}/{meta['ft_id']}/fullTextXML", retries=2, timeout=60)
            source = "Europe PMC"
        except ap.ApiError as e:
            return {**meta, "status": f"fulltext_unavailable_{e.status}", "blocks": [], "blocks_v3": []}
    if xml is None:
        return {**meta, "status": "no_fulltext_id", "blocks": [], "blocks_v3": []}
    try:
        root = ET.fromstring(xml)
    except ET.ParseError:
        return {**meta, "status": "xml_parse_error", "blocks": [], "blocks_v3": []}
    blocks, status = ap.extract_methods(root, extended=False)
    blocks_v3, status_v3 = ap.extract_methods(root, extended=True)
    art = root.find(".//article")
    return {**meta, "status": status, "status_v3": status_v3, "blocks": blocks, "blocks_v3": blocks_v3,
            "article_type": art.get("article-type") if art is not None else None, "fulltext_source": source}


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--seed", type=int, default=20261213)
    p.add_argument("--days-per-month", type=int, default=2)
    p.add_argument("--per-day", type=int, default=6)
    p.add_argument("--per-day-preprints", type=int, default=1)
    p.add_argument("--per-target", type=int, default=3)
    p.add_argument("--workers", type=int, default=3)
    a = p.parse_args()
    rnd = random.Random(a.seed)
    today = datetime.date.today()
    done = seen_ids()
    jobs = []
    for y, m, last in months(datetime.date(2025, 1, 1), today):
        if last < 1:
            continue
        for d in rnd.sample(range(1, last + 1), min(a.days_per_month, last)):
            day = f"{y}-{m:02d}-{d:02d}"
            jobs.append((f"{ap.JOURNALS} AND {ap.WET} AND FIRST_PDATE:[{day} TO {day}]", a.per_day, "general"))
        day = f"{y}-{m:02d}-{rnd.randint(1, last):02d}"
        jobs.append((f"{ap.PREPRINTS} AND {ap.WET} AND FIRST_PDATE:[{y}-{m:02d}-01 TO {y}-{m:02d}-{last:02d}]",
                     a.per_day_preprints, "general"))
    for name in TARGETS:
        jobs.append((f'{ap.JOURNALS} AND FIRST_PDATE:[2025-01-01 TO {today}] AND "{name}"', a.per_target,
                     f"targeted:{name}"))
    with ThreadPoolExecutor(4) as ex:
        results = list(ex.map(lambda j: search(j[0]), jobs))
    todo = {}
    for (q, k, sel), res in zip(jobs, results):
        pool = [r for r in res if r.get("id") not in done and r.get("id") not in todo]
        for r in rnd.sample(pool, min(k, len(pool))):
            todo[r["id"]] = ap.rec_meta(r, sel)
    print(f"[v3 held-out] {len(todo)} new papers to fetch ({len(done)} excluded)", file=sys.stderr)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    n = 0
    with OUT.open("a", encoding="utf-8") as out, ThreadPoolExecutor(a.workers) as ex:
        for rec in ex.map(fetch, list(todo.values())):
            out.write(json.dumps(rec, ensure_ascii=False) + "\n")
            n += 1
            if n % 25 == 0:
                out.flush()
                print(f"[v3 held-out] {n}/{len(todo)}", file=sys.stderr)
    ids = sorted({json.loads(line)["id"] for line in OUT.open(encoding="utf-8")})
    IDS.write_text(json.dumps({
        "what": "Europe PMC ids of the engine v3 held-out set (fetched after the v3 freeze commit). Ids only.",
        "source": str(OUT.relative_to(ROOT)) + " (gitignored)", "seed": a.seed,
        "fetched_at": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "count": len(ids), "ids": ids}, indent=0) + "\n", encoding="utf-8")
    print(f"[v3 held-out] done: {n} appended, {len(ids)} in {OUT.name}; ids -> {IDS.relative_to(ROOT)}",
          file=sys.stderr)


if __name__ == "__main__":
    main()
