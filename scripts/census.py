#!/usr/bin/env python3
"""CellLedger census: how many 2025-2026 open-access papers use a flagged cell line in their Methods?

The frozen engine v2 (scripts/detector.py) and data/cell_lines_db.json are used unchanged. Only the
retrieval differs from `audit_preprints.py fetch`: instead of a monthly sample, every database line is
searched by name, so the result is an absolute count (a lower bound), not a rate.

Source: NCBI PMC, open-access subset, journal articles. Europe PMC was the first choice, but on 2026-12-13 its
search answered in 0.5 to 36 s per query (about 2 h for the 1,131 lines); NCBI E-utilities answered in about
1 s. Preprints are not in the census (Europe PMC holds full text for only about 7% of them).

Sub-commands
  plan    NCBI PMC esearch per line (name + aliases): count + PMCIDs -> data/raw/census_plan.json
  fetch   full text, NCBI PMC efetch (JATS XML, batches of 20, <= 3 requests/s, no key)
                                                            -> data/raw/census_cache.jsonl (resumable)
  scan    offline: engine v2 on the Methods                 -> public/census.json + data/census_sample_30.csv

Statistics rules (CLAUDE.md section 4): tuning papers (data/raw/tuning_cache.jsonl) are excluded and
counted apart. The counts are the engine output; the precision comes from the human labels of the
census sample, never from the engine itself.
"""
import argparse
import collections
import csv
import datetime
import json
import random
import re
import sys
import threading
import time
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import audit_preprints as ap  # noqa: E402
from audit_preprints import ApiError, Matcher, build_report, http_get, load_db, rec_from_xml, wilson  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
RAW = ROOT / "data" / "raw"
PLAN_PATH = RAW / "census_plan.json"
CACHE_PATH = RAW / "census_cache.jsonl"
OUT_PATH = ROOT / "public" / "census.json"
SAMPLE_PATH = ROOT / "data" / "census_sample_30.csv"
LABELS_50 = ROOT / "data" / "validation_sample_50.csv"
START, END = "2025-01-01", "2026-12-12"  # fixed window, same end date as data/literature_counts.json
SCHEMA_VERSION = 1


def retrieval_terms(entry):
    """Quoted search terms for one line. Mirrors the engine's alias modes (retrieval only, the engine is unchanged):
    a 'normal' alias (4+ characters) is searched as is; a 'strict' alias (5 characters or fewer, or a common word,
    for which the engine demands strong evidence anyway) only as a phrase with a cell noun: "X cells", "X cell",
    "line X". Without this, names such as Grey, Horse, SA-4 or DAPT returned more than 128,000 papers
    (measured 2026-12-13)."""
    out = []
    for a in entry.get("match_aliases", []):
        t = a["text"].strip()
        if a["mode"] == "off" or '"' in t or len(t) < 2:
            continue
        if a["mode"] == "normal" and len(t) >= 4:
            terms = [t]
        else:
            terms = [f"{t} cells", f"{t} cell", f"line {t}"]
        for x in terms:
            if x.lower() not in {y.lower() for y in out}:
                out.append(x)
    return out


def line_query(entry):
    terms = retrieval_terms(entry)
    return "(" + " OR ".join(f'"{t}"' for t in terms) + ")" if terms else None


NCBI = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/"
NCBI_FILTER = f'"open access"[filter] AND {START.replace("-", "/")}:{END.replace("-", "/")}[pdat]'
_rate_lock = threading.Lock()
_last = [0.0]


def ncbi_get(endpoint, params, as_json=False, timeout=90):
    with _rate_lock:  # NCBI allows 3 requests per second without an API key
        wait = 0.36 - (time.monotonic() - _last[0])
        if wait > 0:
            time.sleep(wait)
        _last[0] = time.monotonic()
    return http_get(NCBI + endpoint, {**params, "tool": "cellledger"}, retries=3, timeout=timeout, as_json=as_json)


def esearch(term, retmax):
    d = ncbi_get("esearch.fcgi", {"db": "pmc", "term": term, "retmode": "json", "retmax": retmax}, as_json=True)
    r = d.get("esearchresult", {})
    return int(r.get("count", 0)), r.get("idlist", [])


def cmd_plan(a):
    db = load_db()
    jobs = [(e["ac"], e["name"], e["tier"], line_query(e)) for e in db["cell_lines"] if line_query(e)]
    print(f"[plan] {len(jobs)} lines with a searchable alias (of {len(db['cell_lines'])})", file=sys.stderr)

    def one(j):
        ac, name, tier, q = j
        try:
            n, ids = esearch(f"{q} AND {NCBI_FILTER}", a.cap)
            return {"ac": ac, "name": name, "tier": tier, "query_names": q, "count": n, "pmc_uids": ids}
        except ApiError as e:
            return {"ac": ac, "name": name, "tier": tier, "query_names": q, "count": None, "error": str(e),
                    "pmc_uids": []}
    prev = {}
    if PLAN_PATH.exists():  # resume: a line whose query did not change keeps its result
        prev = {(r["ac"], r["query_names"]): r for r in json.loads(PLAN_PATH.read_text(encoding="utf-8"))["lines"]
                if r.get("count") is not None and len(r["pmc_uids"]) >= min(r["count"], a.cap)}
    rows = [{**prev[(j[0], j[3])], "tier": j[2]} for j in jobs if (j[0], j[3]) in prev]
    jobs = [j for j in jobs if (j[0], j[3]) not in prev]
    print(f"[plan] {len(rows)} lines reused, {len(jobs)} to query", file=sys.stderr)
    with ThreadPoolExecutor(3) as ex:
        for i, r in enumerate(ex.map(one, jobs), 1):
            rows.append(r)
            if i % 100 == 0:
                print(f"[plan] {i}/{len(jobs)}", file=sys.stderr)
    rows.sort(key=lambda r: -(r["count"] or 0))
    RAW.mkdir(parents=True, exist_ok=True)
    capped = {r["name"]: r["count"] for r in rows if (r["count"] or 0) > a.cap}
    PLAN_PATH.write_text(json.dumps({"measured_on": str(datetime.date.today()), "window": [START, END],
                                     "source": "NCBI PMC esearch, term: (aliases) AND " + NCBI_FILTER,
                                     "cap_per_line": a.cap, "capped": capped, "lines": rows}) + "\n",
                         encoding="utf-8")
    uniq = {u for r in rows for u in r["pmc_uids"]}
    print(json.dumps({"lines": len(rows), "sum_counts": sum(r["count"] or 0 for r in rows),
                      "unique_papers_to_fetch": len(uniq), "errors": sum(r["count"] is None for r in rows),
                      "capped": capped, "top": [(r["name"], r["count"]) for r in rows[:30]]}, indent=1))


# ----------------------------------------------------------------------------- fetch
def article_ids(art):
    ids = {}
    for el in art.iter("article-id"):
        t, v = el.get("pub-id-type"), (el.text or "").strip()
        if t in ("pmc", "pmcid", "pmcaid") and re.search(r"\d", v):
            ids.setdefault("pmcid", "PMC" + re.search(r"(\d+)", v).group(1))
        elif t in ("pmid", "doi") and v:
            ids.setdefault(t, v)
    return ids


def article_meta(art):
    ids = article_ids(art)
    meta = art.find(".//article-meta")
    title = ap.ws("".join(meta.find(".//article-title").itertext())) if meta is not None and \
        meta.find(".//article-title") is not None else ""
    date = None
    for pd in (meta.findall("pub-date") if meta is not None else []):
        y, m, d = (pd.findtext(k) for k in ("year", "month", "day"))
        if y:
            cand = f"{y}-{int(m or 1):02d}-{int(d or 1):02d}" if (m or "1").isdigit() and (d or "1").isdigit() else y
            date = min(date, cand) if date else cand
    journal = ap.ws(art.findtext(".//journal-title") or "")
    return {"id": ids.get("pmid") or ids.get("pmcid"), "ft_id": ids.get("pmcid"), "source": "MED",
            "doc_type": "journal_article", "doi": ids.get("doi"), "pmid": ids.get("pmid"),
            "pmcid": ids.get("pmcid"), "title": title, "date": date, "server": journal or None,
            "license": None, "selection": "census"}


def fetch_batch(uids, matcher):
    try:
        xml = ncbi_get("efetch.fcgi", {"db": "pmc", "id": ",".join(uids), "rettype": "xml", "retmode": "xml"})
        root = ET.fromstring(xml)
    except (ApiError, ET.ParseError) as e:
        return [], [{"uid": u, "error": str(e)[:160]} for u in uids]
    out = []
    for art in root.iter("article"):
        m = article_meta(art)
        if not m["id"]:
            continue
        rec = rec_from_xml(m, ET.tostring(art, encoding="unicode"), matcher)
        rec["fulltext_source"] = "NCBI PMC"
        rec["pmc_uid"] = (m["pmcid"] or "")[3:]
        out.append(rec)
    return out, []


def cmd_fetch(a):
    if not PLAN_PATH.exists():
        sys.exit("Run `plan` first.")
    plan = json.loads(PLAN_PATH.read_text(encoding="utf-8"))
    matcher = Matcher(load_db())
    done = set()
    if CACHE_PATH.exists():
        done = {json.loads(l).get("pmc_uid") for l in CACHE_PATH.open(encoding="utf-8")}
    uids = sorted({u for r in plan["lines"] for u in r["pmc_uids"]} - done, key=int)
    print(f"[fetch] {len(uids)} papers to fetch ({len(done)} cached)", file=sys.stderr)
    batches = [uids[i:i + a.batch] for i in range(0, len(uids), a.batch)]
    n, errors = 0, []
    with CACHE_PATH.open("a", encoding="utf-8") as out, ThreadPoolExecutor(3) as ex:
        for recs, errs in ex.map(lambda b: fetch_batch(b, matcher), batches):
            for rec in recs:
                out.write(json.dumps(rec, ensure_ascii=False) + "\n")
            errors += errs
            n += len(recs)
            out.flush()
            if n // 500 != (n - len(recs)) // 500:
                print(f"[fetch] {n}/{len(uids)} ({len(errors)} errors)", file=sys.stderr)
    (RAW / "census_fetch_errors.json").write_text(json.dumps(errors), encoding="utf-8")
    print(f"[fetch] done: {n} papers -> {CACHE_PATH}, {len(errors)} uids failed (re-run to retry)", file=sys.stderr)


# ----------------------------------------------------------------------------- scan
def detected(f):
    return f["severity"] not in ("none", "info")


def cmd_scan(a):
    db = load_db()
    matcher = Matcher(db)
    plan = json.loads(PLAN_PATH.read_text(encoding="utf-8"))
    tuning = set()
    if ap.TUNING_PATH.exists():
        tuning = {json.loads(l)["id"] for l in ap.TUNING_PATH.open(encoding="utf-8")}
    recs = {}
    for l in CACHE_PATH.open(encoding="utf-8"):
        r = json.loads(l)
        if r["id"] not in tuning:
            recs.setdefault(r["id"], r)
    status = collections.Counter(r["status"] for r in recs.values())
    reports = []
    for r in recs.values():
        if r["status"] != "ok":
            continue
        rep = build_report(r, matcher)
        rep["doc_type"] = r.get("doc_type")
        rep["fulltext_source"] = r.get("fulltext_source")
        reports.append(rep)
    det = [r for r in reports if any(detected(f) for f in r["findings"])]
    tier_rank = ["CRITICAL_NO_STOCK", "ACTIONABLE_REPLACEMENT", "CELLOSAURUS_CONTAMINATED", "NON_VERIFIABLE"]
    top_tier = lambda r: min((tier_rank.index(f["tier"]) for f in r["findings"] if detected(f)
                              and f["tier"] in tier_rank), default=None)
    by_tier = collections.Counter(tier_rank[top_tier(r)] for r in det if top_tier(r) is not None)
    any_t1 = sum(1 for r in det if any(detected(f) and f["tier"] == "CRITICAL_NO_STOCK" for f in r["findings"]))
    by_line = collections.Counter(f["cell_line"] for r in det for f in {x["cell_line"]: x for x in r["findings"]
                                                                       if detected(x)}.values())
    by_year = collections.Counter((r["date"] or "????")[:4] for r in det)
    by_type = collections.Counter(r["doc_type"] for r in det)
    str_flag = sum(1 for r in det if any("IMPOSSIBLE_STR_CLAIM" in f["flags"] for f in r["findings"]))
    capped = plan.get("capped", {})
    labels = read_labels(SAMPLE_PATH)
    prec = None
    if labels:
        k = sum(1 for v in labels.values() if v == "yes")
        n = sum(1 for v in labels.values() if v in ("yes", "no"))
        if n:
            lo, hi = wilson(k, n)
            prec = {"k": k, "n": n, "rate": round(k / n, 4), "wilson95": [lo, hi],
                    "unsure_excluded": sum(1 for v in labels.values() if v == "unsure"),
                    "estimated_papers_using_flagged_line": [round(len(det) * lo), round(len(det) * k / n),
                                                            round(len(det) * hi)]}
    out = {
        "schema_version": SCHEMA_VERSION, "engine_version": ap.ENGINE_VERSION,
        "generated_at": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
        "window": [START, END],
        "method": {
            "retrieval": "NCBI PMC esearch, open-access subset, one query per database line, publication date in the "
                         "window. Long unambiguous names are searched as is; short or common-word names only as "
                         "'NAME cells', 'NAME cell' or 'line NAME' (the engine demands such evidence for them anyway). "
                         "Query: " + plan["source"],
            "full_text": "NCBI PMC efetch (JATS XML, the same format the engine was validated on)",
            "not_covered": "preprints; papers outside the PMC open-access subset",
            "engine": "detector v2, rules frozen in commit 9ff0f42, unchanged; Methods section only",
            "lines_searched": len(plan["lines"]),
            "cap_per_line": plan.get("cap_per_line"),
            "capped_searches": capped,
            "excluded_tuning_papers": len(tuning),
            "meaning": "a detection is a name match with cell-line evidence in the Methods; it is not proof that the "
                       "stock used was contaminated. The count is a lower bound: papers outside Europe PMC open "
                       "access, without a Methods section, or naming the line only elsewhere are not counted.",
        },
        "papers": {"found": len(recs), "by_status": dict(status), "scanned_ok": len(reports)},
        "detections": {
            "papers_with_detection": len(det),
            "papers_by_highest_tier": dict(by_tier),
            "papers_with_iclac_table1_line": any_t1,
            "papers_with_str_contradiction_candidate": str_flag,
            "by_doc_type": dict(by_type), "by_year": dict(sorted(by_year.items())),
            "top_lines": dict(by_line.most_common(20)),
        },
        "precision_census_sample": prec if prec else "pending: human labels in data/census_sample_30.csv",
    }
    OUT_PATH.write_text(json.dumps(out, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    (RAW / "census_detections.json").write_text(json.dumps(det, ensure_ascii=False), encoding="utf-8")
    write_sample(det, a.seed, a.n)
    print(json.dumps({k: out[k] for k in ("papers", "detections", "precision_census_sample")}, indent=1))


HUMAN_USE = "human_label_uses_problematic_line (yes/no/unsure)"


def read_labels(path):
    if not path.exists():
        return {}
    with path.open(encoding="utf-8-sig") as fh:
        return {row["europepmc_id"]: (row.get(HUMAN_USE) or "").strip().lower()
                for row in csv.DictReader(fh) if (row.get("labeller") or "").strip()}


def write_sample(det, seed, n):
    if SAMPLE_PATH.exists() and read_labels(SAMPLE_PATH):
        print(f"[sample] {SAMPLE_PATH.name} already holds human labels: not overwritten", file=sys.stderr)
        return
    seen = set()
    if LABELS_50.exists():
        with LABELS_50.open(encoding="utf-8-sig") as fh:
            seen = {row["europepmc_id"] for row in csv.DictReader(fh)}
    pool = sorted((r for r in det if r["europepmc_id"] not in seen), key=lambda r: r["id"])
    chosen = random.Random(seed).sample(pool, min(n, len(pool)))
    with SAMPLE_PATH.open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["sample_id", "stratum", "doc_type", "europepmc_id", "doi", "title", "url", "auto_severity",
                    "auto_flags", "auto_cell_lines", "auto_matched_text", "auto_evidence_type", "auto_first_sentence",
                    HUMAN_USE, "human_notes", "labeller"])
        for i, r in enumerate(chosen, 1):
            f = [x for x in r["findings"] if detected(x)]
            ev = f[0]["evidence"][0] if f and f[0].get("evidence") else {}
            url = r["url"] or (f"https://europepmc.org/article/PMC/{r['pmcid']}" if r.get("pmcid") else "")
            w.writerow([i, "CENSUS_detection", r.get("doc_type"), r["europepmc_id"], r["doi"], r["title"], url,
                        r["severity"], ";".join(sorted({fl for x in f for fl in x["flags"]})),
                        ";".join(x["cell_line"] for x in f), ev.get("matched_text", ""),
                        ev.get("evidence_type", ""), ev.get("sentence", "")[:400], "", "", ""])
    print(f"[sample] {len(chosen)} census detections (random, seed {seed}, papers of the first sample excluded) "
          f"-> {SAMPLE_PATH}", file=sys.stderr)


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("plan")
    s.add_argument("--cap", type=int, default=3000, help="max PMC ids kept per line")
    s.set_defaults(fn=cmd_plan)
    s = sub.add_parser("fetch")
    s.add_argument("--batch", type=int, default=100)
    s.set_defaults(fn=cmd_fetch)
    s = sub.add_parser("scan")
    s.add_argument("--seed", type=int, default=2026)
    s.add_argument("--n", type=int, default=30)
    s.set_defaults(fn=cmd_scan)
    a = p.parse_args()
    a.fn(a)


if __name__ == "__main__":
    main()
