#!/usr/bin/env python3
"""Census v3: a second, larger blind labelling sheet for engine v3, drawn from an exhaustive census.

Why: data/validation_v3_sample.csv (68 rows, human-request A3) gives wide intervals. This census adds about 100
blind rows from DIFFERENT papers, so the v2 -> v3 switch rule and the published precision rest on ~170 labels.

Population: NCBI PMC open-access journal articles, 2025-01-01 to 2026-12-12, that name at least one line of
data/cell_lines_db.json (one esearch per line, terms from census.retrieval_terms; cap per line).
Excluded, so that no paper used to design or already used to measure the engines can enter:
  - the tuning set (data/tuning_ids.json) and the v2 held-out set (data/raw/methods_cache.jsonl): v3 DESIGN data;
  - the v3 held-out set (data/heldout_v3_ids.json, data/raw/heldout_v3_cache.jsonl): the sheet being labelled;
  - every paper of data/validation_sample_50.csv and data/validation_v3_sample.csv.
Order: the PMC ids are shuffled with a fixed seed before fetching, so the papers fetched at any moment are a
uniform random sample of the census; the sheet can be drawn before the fetch ends, and `count` tells how far it is.

Engines: v2 (scripts/detector.py) and v3 (scripts/detector_v3.py), both frozen, unchanged. Both Methods
extractions are kept (v2 headings and v3 extended headings), as in scripts/fetch_heldout_v3.py.

Disk: the cache is gzip-compressed and keeps the Methods text only when it contains one of the names the paper was
retrieved for (otherwise no line of the plan can be detected in it); the fetch stops below 1 GB of free disk.

Sub-commands
  plan    NCBI esearch per line (corrected retrieval terms)   -> data/raw/census_v3_plan.json
  fetch   NCBI efetch, shuffled order, resumable              -> data/raw/census_v3_cache.jsonl.gz
  sheet   blind sheet, ~100 rows                              -> data/validation_v3_census_sample.csv
  count   engine counts (v2 and v3) on everything fetched     -> data/census_v3_counts.json
  score   precision of v2 / v3 on the labelled rows, alone and pooled with validation_v3_sample.csv
                                                              -> data/validation_metrics_v3_census.json
Labels come from a person (human-request.md A4). An agent never fills them.
"""
import argparse
import collections
import csv
import datetime
import gzip
import json
import random
import re
import shutil
import sys
import xml.etree.ElementTree as ET
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
import audit_preprints as ap  # noqa: E402
import build_v3_sample as S  # noqa: E402
import census as C  # noqa: E402
import detector as V2  # noqa: E402
import detector_v3 as V3  # noqa: E402

RAW = ROOT / "data" / "raw"
PLAN = RAW / "census_v3_plan.json"
CACHE = RAW / "census_v3_cache.jsonl.gz"
SHEET = ROOT / "data" / "validation_v3_census_sample.csv"
COUNTS = ROOT / "data" / "census_v3_counts.json"
METRICS = ROOT / "data" / "validation_metrics_v3_census.json"
SEED = 20261214
MIN_FREE_BYTES = 1_000_000_000
SELECTION = "census"


# ----------------------------------------------------------------------------- exclusions
def _ids_from_jsonl(path):
    out = set()
    if path.exists():
        with path.open(encoding="utf-8") as fh:
            for line in fh:
                r = json.loads(line)
                out.update(str(r[k]) for k in ("id", "pmid", "pmcid") if r.get(k))
    return out


def _ids_from_csv(path, cols=("europepmc_id", "pmcid")):
    out = set()
    if path.exists():
        with path.open(encoding="utf-8-sig") as fh:
            for row in csv.DictReader(fh):
                out.update(row[c].strip() for c in cols if (row.get(c) or "").strip())
    return out


def excluded_ids():
    ids = set()
    for p in (ROOT / "data" / "tuning_ids.json", ROOT / "data" / "heldout_v3_ids.json"):
        if p.exists():
            ids |= set(json.loads(p.read_text(encoding="utf-8"))["ids"])
    ids |= _ids_from_jsonl(ap.TUNING_PATH) | _ids_from_jsonl(ap.CACHE_PATH) | _ids_from_jsonl(S.CACHE)
    ids |= _ids_from_csv(ROOT / "data" / "validation_sample_50.csv") | _ids_from_csv(S.OUT)
    return ids


# ----------------------------------------------------------------------------- plan
def cmd_plan(a):
    C.PLAN_PATH = PLAN  # census.cmd_plan writes to its module constant; keep the first census plan untouched
    C.cmd_plan(a)


def plan_terms():
    """pmc uid -> lowercase retrieval terms of every line that retrieved it."""
    plan = json.loads(PLAN.read_text(encoding="utf-8"))
    terms = collections.defaultdict(set)
    for row in plan["lines"]:
        ts = {t.lower() for t in re.findall(r'"([^"]+)"', row.get("query_names") or "")}
        # strict aliases are searched as "X cells": keep the bare alias for the Methods text filter
        ts |= {re.sub(r"^line |\s+cells?$", "", t) for t in ts}
        for u in row["pmc_uids"]:
            terms[u] |= ts
    return plan, terms


# ----------------------------------------------------------------------------- fetch
def fetch_batch(uids, terms):
    try:
        xml = C.ncbi_get("efetch.fcgi", {"db": "pmc", "id": ",".join(uids), "rettype": "xml", "retmode": "xml"})
        root = ET.fromstring(xml)
    except (ap.ApiError, ET.ParseError) as e:
        return [], [{"uid": u, "error": str(e)[:160]} for u in uids]
    out = []
    for art in root.iter("article"):
        m = C.article_meta(art)
        if not m["id"]:
            continue
        uid = (m["pmcid"] or "")[3:]
        blocks, status = ap.extract_methods(art, extended=False)
        blocks_v3, status_v3 = ap.extract_methods(art, extended=True)
        text = " ".join(b["text"] for b in blocks_v3).lower()
        keep = any(t in text for t in terms.get(uid, ()))
        rec = {**m, "selection": SELECTION, "pmc_uid": uid, "fulltext_source": "NCBI PMC",
               "article_type": art.get("article-type"), "status": status, "status_v3": status_v3,
               "text_kept": keep}
        if keep:
            rec["blocks_v3"] = blocks_v3
            rec["blocks"] = None if blocks == blocks_v3 else blocks  # None = same as blocks_v3
        out.append(rec)
    return out, []


def cmd_fetch(a):
    if not PLAN.exists():
        sys.exit("Run `plan` first.")
    plan, terms = plan_terms()
    skip = excluded_ids()
    done = {r["pmc_uid"] for r in read_cache(text=False)}
    uids = sorted({u for row in plan["lines"] for u in row["pmc_uids"]}, key=int)
    random.Random(SEED).shuffle(uids)  # any prefix of this order is a uniform random sample of the census
    todo = [u for u in uids if u not in done and f"PMC{u}" not in skip]
    print(f"[fetch] {len(uids)} papers in the census, {len(done)} cached, {len(todo)} to fetch", file=sys.stderr)
    batches = [todo[i:i + a.batch] for i in range(0, len(todo), a.batch)]
    n, errors = 0, []
    with gzip.open(CACHE, "at", encoding="utf-8") as out, ThreadPoolExecutor(3) as ex:
        for k in range(0, len(batches), 30):  # check the disk every 30 batches
            if shutil.disk_usage(RAW).free < MIN_FREE_BYTES:
                print("[fetch] stopped: less than 1 GB of free disk", file=sys.stderr)
                break
            for recs, errs in ex.map(lambda b: fetch_batch(b, terms), batches[k:k + 30]):
                for rec in recs:
                    if rec["id"] in skip or (rec.get("pmid") and rec["pmid"] in skip):
                        continue
                    out.write(json.dumps(rec, ensure_ascii=False) + "\n")
                    n += 1
                errors += errs
            out.flush()
            print(f"[fetch] {n}/{len(todo)} ({len(errors)} failed uids)", file=sys.stderr)
    (RAW / "census_v3_fetch_errors.json").write_text(json.dumps(errors), encoding="utf-8")
    print(f"[fetch] done: {n} papers -> {CACHE.name}; re-run to resume or retry", file=sys.stderr)


def read_cache(text=True):
    if not CACHE.exists():
        return
    try:
        with gzip.open(CACHE, "rt", encoding="utf-8") as fh:
            for line in fh:
                try:
                    r = json.loads(line)
                except json.JSONDecodeError:  # last line cut by an interrupted run
                    continue
                if text and r.get("text_kept") and r.get("blocks") is None:
                    r["blocks"] = r["blocks_v3"] if r.get("status") == "ok" else []
                yield r
    except EOFError:  # gzip stream cut by an interrupted run: keep what was read
        return


# ----------------------------------------------------------------------------- engines (parallel)
_D = {}


def _init():
    db = json.loads(S.DB.read_text(encoding="utf-8"))
    _D["v2"], _D["v3"] = V2.Detector(db), V3.Detector(db)


def _judge(r):
    """(record id, {line: (tier, flags)} for v2, same for v3, name mentions) for one stored paper."""
    c2, c3 = S.engines(r, _D["v2"], _D["v3"])
    sents = S.sentences(r)
    names = S.name_mentions(sents, _D["v3"])
    slim = lambda c: {k: [f["ac"], f["tier"], f["flags"]] for k, f in c.items()}
    return r["id"], slim(c2), slim(c3), {k: list(v) for k, v in names.items()}


def judged(workers):
    recs = [r for r in read_cache() if r.get("text_kept")]
    with ProcessPoolExecutor(workers, initializer=_init) as ex:
        res = list(ex.map(_judge, recs, chunksize=20))
    return {r["id"]: r for r in recs}, {rid: (c2, c3, names) for rid, c2, c3, names in res}


# ----------------------------------------------------------------------------- sheet
def cmd_sheet(a):
    if SHEET.exists() and any((row.get("labeller") or "").strip() or (row.get(S.USE) or "").strip()
                              for row in csv.DictReader(SHEET.open(encoding="utf-8-sig"))):
        sys.exit(f"{SHEET.name} already holds human labels: not overwritten.")
    recs, res = judged(a.workers)
    db = json.loads(S.DB.read_text(encoding="utf-8"))
    table1 = {e["name"] for e in db["cell_lines"] if e["tier"] == "CRITICAL_NO_STOCK"}
    pools = collections.defaultdict(list)
    for rid in sorted(res):
        c2, c3, names = res[rid]
        for line in sorted(set(c2) | set(c3)):
            ac = (c3.get(line) or c2[line])[0]
            pools["D"].append((rid, line, ac))
        for line, (k, span, ac, tier) in names.items():
            if line in c2 or line in c3 or tier not in S.TIERS_CHECKED or len(V3.norm_key(span)) < 3:
                continue
            pools["R"].append((rid, line, ac))
    rnd = random.Random(a.seed)
    chosen = rnd.sample(pools["D"], min(a.detections, len(pools["D"])))
    chosen += rnd.sample(pools["R"], min(a.misses, len(pools["R"])))
    rnd.shuffle(chosen)
    with SHEET.open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(S.HEADER)
        for i, (rid, line, ac) in enumerate(chosen, 1):
            r = recs[rid]
            sents = S.sentences(r)
            names = res[rid][2]
            if line in names:
                k, span = names[line][0], names[line][1]
            else:  # RRID-only or alias outside the candidate list: first sentence holding the line name
                span = line
                k = next((j for j, s in enumerate(sents) if line.lower() in s.lower()), 0)
            auth = " | ".join(s[:300] for s in sents if S.AUTH.search(s))[:900] if line in table1 else ""
            url = f"https://doi.org/{r['doi']}" if r.get("doi") else f"https://pmc.ncbi.nlm.nih.gov/articles/{r['pmcid']}/"
            w.writerow([f"C{i:03d}", r["id"], r.get("pmcid") or "", r.get("doi") or "", url, (r.get("title") or "")[:200],
                        SELECTION, line, ac, span, S.excerpt(sents, k, span) if sents else "", auth, "", "", "", ""])
    fetched = sum(1 for _ in read_cache(text=False))
    print(f"papers fetched: {fetched}, with a retrieval name in Methods: {len(recs)}; pools: "
          f"{ {k: len(v) for k, v in pools.items()} }")
    print(f"wrote {len(chosen)} blind rows -> {SHEET.relative_to(ROOT)} (seed {a.seed})")


# ----------------------------------------------------------------------------- count
def cmd_count(a):
    plan = json.loads(PLAN.read_text(encoding="utf-8"))
    census_size = len({u for row in plan["lines"] for u in row["pmc_uids"]})
    status = collections.Counter()
    fetched = 0
    for r in read_cache(text=False):
        fetched += 1
        status[r.get("status_v3") or r.get("status")] += 1
    recs, res = judged(a.workers)
    out = {"schema_version": 1, "computed_at": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
           "what": "Engine output (v2 and v3, unchanged) on the papers of the v3 census fetched so far. Detections are "
                   "not human-validated: precision comes from data/validation_v3_census_sample.csv.",
           "population": {"source": "NCBI PMC open-access journal articles, 2025-01-01 to 2026-12-12, naming a line "
                                    "of data/cell_lines_db.json", "papers_in_census": census_size,
                          "cap_per_line": plan.get("cap_per_line"), "capped_lines": plan.get("capped", {})},
           "fetched": {"papers": fetched, "share_of_census": round(fetched / census_size, 4) if census_size else None,
                       "by_methods_status_v3": dict(status), "with_a_retrieval_name_in_methods": len(recs),
                       "order": f"random (seed {SEED}): the fetched papers are a uniform sample of the census"}}
    for eng, i in (("v2", 0), ("v3", 1)):
        det = {rid: v[i] for rid, v in res.items() if v[i]}
        out[eng] = {"papers_with_detection": len(det),
                    "papers_with_iclac_table1_line": sum(any(t == "CRITICAL_NO_STOCK" for _, t, _ in c.values())
                                                         for c in det.values()),
                    "papers_with_str_contradiction_candidate": sum(any("IMPOSSIBLE_STR_CLAIM" in fl for _, _, fl in c.values())
                                                                   for c in det.values()),
                    "top_lines": dict(collections.Counter(k for c in det.values() for k in c).most_common(15))}
    COUNTS.write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps({k: out[k] for k in ("fetched", "v2", "v3")}, indent=1))


# ----------------------------------------------------------------------------- score
def _score_rows(rows, verdict):
    lab = lambda r: (r[S.USE] or "").strip().lower()
    out = []
    for r in rows:
        if lab(r) not in ("yes", "no", "unsure"):
            continue
        c2, c3 = verdict(r["europepmc_id"])
        line = r["cell_line"]
        out.append({"label": lab(r), "str_label": (r[S.STR] or "").strip().lower(), "v2": line in c2, "v3": line in c3,
                    "str_v2": line in c2 and "IMPOSSIBLE_STR_CLAIM" in c2[line][2],
                    "str_v3": line in c3 and "IMPOSSIBLE_STR_CLAIM" in c3[line][2]})
    return out


def _metrics(scored):
    rate = lambda k, n: {"k": k, "n": n, "rate": round(k / n, 4) if n else None,
                         "wilson95": ap.wilson(k, n) if n else None}

    def prec(eng):
        dec = [s for s in scored if s[eng] and s["label"] != "unsure"]
        tp = sum(s["label"] == "yes" for s in dec)
        return {**rate(tp, len(dec)), "false_positives": len(dec) - tp}
    yes = [s for s in scored if s["label"] == "yes"]
    return {"rows": len(scored), "unsure": sum(s["label"] == "unsure" for s in scored),
            "precision": {"v2": prec("v2"), "v3": prec("v3")},
            "confirmed_uses_found": {"v2": rate(sum(s["v2"] for s in yes), len(yes)),
                                     "v3": rate(sum(s["v3"] for s in yes), len(yes))},
            "str_flag_precision": {e: rate(sum(s["str_label"] == "yes" for s in scored if s[f"str_{e}"]),
                                           sum(s[f"str_{e}"] and s["str_label"] in ("yes", "no") for s in scored))
                                   for e in ("v2", "v3")}}


def cmd_score(a):
    rows = list(csv.DictReader(SHEET.open(encoding="utf-8-sig")))
    missing = [r["row_id"] for r in rows if (r[S.USE] or "").strip().lower() not in ("yes", "no", "unsure")]
    if missing and not a.partial:
        sys.exit(f"{len(missing)} rows without a usage label (e.g. {missing[:5]}). Labels come from a person; stop.")
    ids = {r["europepmc_id"] for r in rows}
    _init()
    recs = {r["id"]: r for r in read_cache() if r["id"] in ids}
    slim = lambda c: {k: [f["ac"], f["tier"], f["flags"]] for k, f in c.items()}

    def census_verdict(pid):
        c2, c3 = S.engines(recs[pid], _D["v2"], _D["v3"])
        return slim(c2), slim(c3)
    census = _score_rows(rows, census_verdict)
    out = {"schema_version": 1, "computed_at": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
           "engines": {"v2": V2.ENGINE_VERSION, "v3": V3.ENGINE_VERSION}, "partial_preview": bool(missing),
           "census_sheet": {"source": str(SHEET.relative_to(ROOT)), **_metrics(census)}}
    first = list(csv.DictReader(S.OUT.open(encoding="utf-8-sig"))) if S.OUT.exists() else []
    if first and all((r[S.USE] or "").strip() for r in first):
        held = {r["id"]: r for r in S.records()}

        def held_verdict(pid):
            c2, c3 = S.engines(held[pid], _D["v2"], _D["v3"])
            return slim(c2), slim(c3)
        out["pooled_with_validation_v3_sample"] = {
            "sources": [str(S.OUT.relative_to(ROOT)), str(SHEET.relative_to(ROOT))],
            "note": "Two blind sheets from different papers: a uniform day sample plus targeted searches, and this "
                    "census. Pooled counts, not a weighted population estimate.",
            **_metrics(_score_rows(first, held_verdict) + census)}
    else:
        out["pooled_with_validation_v3_sample"] = "pending: data/validation_v3_sample.csv is not fully labelled"
    if not missing:
        METRICS.write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps(out, indent=1, ensure_ascii=False)[:3000])
    print("(PREVIEW: unlabelled rows remain, nothing written)" if missing else f"-> {METRICS.relative_to(ROOT)}")


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("plan")
    s.add_argument("--cap", type=int, default=3000, help="max PMC ids kept per line")
    s.set_defaults(fn=cmd_plan)
    s = sub.add_parser("fetch")
    s.add_argument("--batch", type=int, default=20)
    s.set_defaults(fn=cmd_fetch)
    s = sub.add_parser("sheet")
    s.add_argument("--detections", type=int, default=85, help="random pairs counted by v2 or v3")
    s.add_argument("--misses", type=int, default=15, help="random pairs both engines reject (miss check)")
    s.add_argument("--seed", type=int, default=SEED)
    s.add_argument("--workers", type=int, default=6)
    s.set_defaults(fn=cmd_sheet)
    s = sub.add_parser("count")
    s.add_argument("--workers", type=int, default=6)
    s.set_defaults(fn=cmd_count)
    s = sub.add_parser("score")
    s.add_argument("--partial", action="store_true")
    s.set_defaults(fn=cmd_score)
    a = p.parse_args()
    a.fn(a)


if __name__ == "__main__":
    main()
