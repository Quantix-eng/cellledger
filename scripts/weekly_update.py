#!/usr/bin/env python3
"""CellLedger weekly update: add the papers published in the last days to public/reports.json.

Run by the scheduled job in .github/workflows/ci.yml (every Monday). Locally:
    .venv/bin/python scripts/weekly_update.py --days 8

What it does
  1. Europe PMC search: open-access journal articles and bioRxiv/medRxiv preprints with full text, first
     published in the last --days days, mentioning cell lines or cell culture (same queries as the offline
     scan, `audit_preprints.py fetch`). Default relevance ranking, capped per run: not a random sample.
  2. Full text: NCBI PMC first for journal articles (faster), Europe PMC otherwise.
  3. Engine v2 (scripts/detector.py, rules frozen in commit 9ff0f42), unchanged, on the Methods section.
  4. Only papers with a counted finding are appended to the ledger, with selection "weekly:<date>".

What it never does
  - It never changes the statistics. meta.scan, meta.honesty, meta.concept_stats and the validation
    figures describe the frozen held-out scan only; weekly papers are logged apart in meta.weekly_updates.
  - It never re-adds a paper already in the ledger, a paper a human labelled as a false positive
    (meta.human_review), or a paper of the tuning set (data/tuning_ids.json).
  - Weekly papers are NOT human-reviewed: the report page says so.
"""
import argparse
import datetime
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import audit_preprints as ap  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
TUNING_IDS_PATH = ROOT / "data" / "tuning_ids.json"
COUNTED = ("low", "medium", "high", "critical")
MAX_RUN_LOG = 26  # about six months of weekly runs kept in meta.weekly_updates.runs


def excluded_ids(data):
    """Ids that must never be (re-)added: ledger, human-labelled false positives, tuning set."""
    out = set()
    for r in data["reports"]:
        out.update(x for x in (r.get("europepmc_id"), r.get("id")) if x)
    hr = data["meta"].get("human_review") or {}
    out.update(x["id"] for x in hr.get("excluded_false_positives", []) if x.get("id"))
    if TUNING_IDS_PATH.exists():
        out.update(json.loads(TUNING_IDS_PATH.read_text(encoding="utf-8"))["ids"])
    return out


def candidates(start, end, per_journals, per_preprints, search=None):
    search = search or ap.epmc_search
    dates = f"FIRST_PDATE:[{start} TO {end}]"
    jobs = [(f"{ap.JOURNALS} AND {ap.WET} AND {dates}", per_journals),
            (f"{ap.PREPRINTS} AND {ap.WET} AND {dates}", per_preprints)]
    sel = f"weekly:{end}"
    out = []
    for q, n in jobs:
        if n > 0:
            out += [ap.rec_meta(r, sel) for r in search(q, n, page=min(max(n, 1), 100))]
    return out


def fetch(meta, matcher):
    if meta["doc_type"] == "journal_article":
        return ap.fetch_one_fast(meta, matcher)
    rec = ap.fetch_one(meta, matcher)
    rec["fulltext_source"] = "Europe PMC"
    return rec


def flagged_report(rec, matcher):
    """Report for one fetched record, or None when the Methods hold no counted finding."""
    if rec.get("status") != "ok":
        return None
    rep = ap.build_report(rec, matcher)
    if rep["severity"] not in COUNTED:
        return None
    rep["dataset"] = "weekly"
    rep["doc_type"] = rec.get("doc_type", "journal_article")
    if rep["doc_type"] == "journal_article":
        rep["server"] = None  # same convention as the scan and the on-demand audit: journals carry no server
    rep["stats"].pop("reject_examples", None)
    return rep


def merge(data, new, run):
    """Insert new reports among the flagged ones (same order as the scan) and log the run."""
    sev_order = ap.SEVERITY_ORDER
    keep = [r for r in data["reports"] if r["severity"] != "none"] + new
    clean = [r for r in data["reports"] if r["severity"] == "none"]
    keep.sort(key=lambda r: (sev_order.index(r["severity"]), r.get("date") or ""), reverse=True)
    data["reports"] = keep + clean
    log = data["meta"].setdefault("weekly_updates", {
        "what": "Papers published since the frozen scan, checked every week by the unchanged engine v2. Added to "
                "the ledger only; never used in statistics; not human-reviewed.",
        "source": "Europe PMC REST search (journals and bioRxiv/medRxiv preprints, open access, full text); full "
                  "text from NCBI PMC or Europe PMC",
        "runs": [],
    })
    log["last_run"] = run["ran_at"]
    log["runs"] = (log.get("runs", []) + [run])[-MAX_RUN_LOG:]
    return data


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--days", type=int, default=8, help="window ending today (8 = one week plus overlap)")
    p.add_argument("--journals", type=int, default=200, help="max journal articles per run")
    p.add_argument("--preprints", type=int, default=60, help="max preprints per run")
    p.add_argument("--workers", type=int, default=6)
    p.add_argument("--no-openalex", action="store_true")
    p.add_argument("--dry-run", action="store_true", help="print the summary, write nothing")
    a = p.parse_args(argv)

    data = json.loads(ap.REPORTS_PATH.read_text(encoding="utf-8"))
    today = datetime.date.today()
    start = today - datetime.timedelta(days=a.days)
    matcher = ap.Matcher(ap.load_db())
    skip = excluded_ids(data)
    todo, seen = [], set()
    for m in candidates(start, today, a.journals, a.preprints):
        if m["id"] and m["id"] not in skip and m["id"] not in seen:
            seen.add(m["id"])
            todo.append(m)
    print(f"[weekly] {len(todo)} new papers to read ({start} to {today})", file=sys.stderr)

    status, new = {}, []
    with ThreadPoolExecutor(a.workers) as ex:
        for rec in ex.map(lambda m: fetch(m, matcher), todo):
            status[rec["status"]] = status.get(rec["status"], 0) + 1
            rep = flagged_report(rec, matcher)
            if rep:
                new.append(rep)
    if new and not a.no_openalex:
        cache = ap.load_openalex_cache()
        ap.add_openalex(new, cache)
        ap.save_openalex_cache(cache)

    run = {"ran_at": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
           "window": [str(start), str(today)], "engine_version": ap.ENGINE_VERSION,
           "papers_read": len(todo), "status": status, "papers_added": len(new),
           "added_ids": [r["id"] for r in new]}
    print(json.dumps(run, indent=1))
    if a.dry_run:
        return 0
    ap.REPORTS_PATH.write_text(json.dumps(merge(data, new, run), ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"[weekly] {len(new)} reports added -> {ap.REPORTS_PATH}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
