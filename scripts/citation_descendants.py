#!/usr/bin/env python3
"""Papers citing a published report, and whether their own Methods name the same listed cell line.

    python3 scripts/citation_descendants.py      # network: OpenAlex (citing works) + Europe PMC (full text)
    -> public/descendants.json       one level: report -> papers that cite it (read by /report/[id], /methodology)
    -> data/descendants_review.csv   one row per "same line" link, for a human to label (never filled by an agent)

Method
  1. Each published report (public/reports.json) with an OpenAlex work id: list the works that cite it
     (OpenAlex filter cites:W...).
  2. A citing work with a PMCID is read from Europe PMC full text, Methods section only, with the frozen
     detection engine (scripts/detector.py, unchanged). No other full-text source is used.
  3. Each link falls in one group:
       same_line        the citing paper's Methods name a line that is also flagged in the cited report;
       other_line       its Methods name a different listed line;
       no_listed_line   its Methods were read and name no listed line;
       not_read         no full text in Europe PMC, or no Methods section, or the full text failed.
  4. Human labels in data/descendants_review.csv decide what is highlighted: a "same_line" link is
     pending until a person labels it yes (confirmed), no (rejected) or unsure.

Limits (also written in the output): citing a paper is not receiving its cells; only Europe PMC open full
text is read; the engine's measured precision comes from a different sample; these papers are never part
of the held-out statistics. scripts/audit_preprints.py is imported, never modified.
"""
import csv
import datetime
import json
import os
import sys
import urllib.parse
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import audit_preprints as ap  # noqa: E402
from audit_preprints import ENGINE_VERSION, analyse_blocks  # noqa: E402  (follows CELLLEDGER_ENGINE)

ROOT = Path(__file__).resolve().parent.parent
REPORTS = ROOT / "public" / "reports.json"
OUT = ROOT / "public" / "descendants.json"
REVIEW = ROOT / "data" / "descendants_review.csv"
CACHE = ROOT / "data" / "raw" / "descendants_cache.jsonl"  # gitignored: per-PMCID engine result
SCHEMA_VERSION = 1
OPENALEX = "https://api.openalex.org/works"
GROUPS = ("same_line", "other_line", "no_listed_line", "not_read")
HUMAN = "human_label_uses_same_line (yes/no/unsure)"
REVIEW_COLS = ["parent_report_id", "parent_title", "cell_line", "ac", "citing_pmcid", "citing_doi",
               "citing_title", "citing_europepmc_url", "auto_severity", "auto_sentence", HUMAN, "human_notes",
               "labeller"]
LIMITATIONS = [
    "Citing a paper is not receiving its cells: two labs can buy the same line independently.",
    "Only papers with open full text in Europe PMC are read (Methods section only); the others are counted "
    "as not read.",
    "A 'same line' link is a detection by the engine; it is highlighted only after a person confirms it.",
    "The engine's measured precision comes from the held-out sample, not from citing papers.",
    "One level only: papers that cite the report, not the papers that cite those.",
    "OpenAlex citation lists are incomplete and change over time; the retrieval date is given.",
]


def wid(url):
    return (url or "").rstrip("/").rsplit("/", 1)[-1] or None


def pmcid_of(work):
    p = ((work.get("ids") or {}).get("pmcid") or "").rstrip("/").rsplit("/", 1)[-1]
    if not p:
        return None
    return p.upper() if p.upper().startswith("PMC") else "PMC" + p


def citing_works(work_id):
    """All works citing work_id (OpenAlex cursor pagination). Raises ap.ApiError on failure."""
    out, cursor = [], "*"
    params = {"filter": f"cites:{work_id}", "per-page": 200,
              "select": "id,doi,ids,display_name,publication_year,type"}
    if os.environ.get("OPENALEX_API_KEY"):
        params["api_key"] = os.environ["OPENALEX_API_KEY"]
    while cursor:
        d = ap.http_get(OPENALEX, {**params, "cursor": cursor}, retries=3, timeout=30, as_json=True)
        out += d.get("results", [])
        cursor = (d.get("meta") or {}).get("next_cursor")
        if not d.get("results"):
            break
    return out


def engine_result(pmcid, matcher):
    """Methods-only engine output for one PMCID read from Europe PMC (offline run)."""
    return summarise(ap.fetch_one({"id": pmcid, "ft_id": pmcid}, matcher), matcher)


def summarise(rec, matcher):
    """Small summary of the engine output for one record (no full text kept). Shared with scripts/citing_api.py."""
    if not rec["blocks"]:
        return {"status": rec["status"], "lines": []}
    findings, _ = analyse_blocks(rec["blocks"], matcher)
    lines = []
    for f in findings:
        if f["severity"] == "info":  # criticism or exclusion context: not a use
            continue
        e = (f.get("evidence") or [{}])[0]
        lines.append({"cell_line": f["cell_line"], "ac": f["ac"], "tier": f["tier"], "severity": f["severity"],
                      "sentence": e.get("sentence"), "match": e.get("match"), "section": e.get("section")})
    return {"status": rec["status"], "lines": lines}


NOT_READ = {
    "no_methods_section": "no Methods section found",
    "no_open_body": "no open full text in NCBI PMC",
    "time_budget": "not read: time limit of the on-request check",
    "over_limit": "not read: over the number of papers read per on-request check",
}


def classify(parent_acs, result, source="Europe PMC"):
    """Group of one citing link, given the cited report's flagged ACs and the citing paper's engine result."""
    if result is None:
        return "not_read", f"no full text in {source}"
    if result["status"] != "ok":
        return "not_read", NOT_READ.get(result["status"], "full text unavailable")
    acs = {x["ac"] for x in result["lines"]}
    if acs & set(parent_acs):
        return "same_line", None
    if acs:
        return "other_line", None
    return "no_listed_line", None


def make_child(c, parent_acs, res, review_of=lambda pmcid, ac: "pending", source="Europe PMC"):
    """One citing paper as published in descendants.json. review_of(pmcid, ac) gives the human review status."""
    p = pmcid_of(c)
    group, reason = classify(parent_acs, res, source)
    lines = (res or {}).get("lines", [])
    child = {"openalex_id": c.get("id"), "doi": (c.get("doi") or "").replace("https://doi.org/", "") or None,
             "pmcid": p, "title": c.get("display_name"), "year": c.get("publication_year"), "type": c.get("type"),
             "group": group, "reason": reason,
             "europepmc_url": f"https://europepmc.org/article/PMC/{p}" if p else None,
             "lines": [{**x, "review": review_of(p, x["ac"])} for x in lines
                       if group == "same_line" and x["ac"] in parent_acs],
             "other_lines": [x["cell_line"] for x in lines if group == "other_line"]}
    if group == "same_line" and child["lines"] and all(x["review"] == "rejected" for x in child["lines"]):
        child["group"], child["reason"] = "no_listed_line", "engine match rejected by human review"
    return child


def sort_children(children):
    order = {g: i for i, g in enumerate(GROUPS)}
    children.sort(key=lambda c: (order[c["group"]], -(c["year"] or 0), c["title"] or ""))
    return children


def load_review(path=REVIEW):
    if not path.exists():
        return {}
    with path.open(encoding="utf-8-sig") as fh:
        return {(r["parent_report_id"], r["citing_pmcid"], r["ac"]): r for r in csv.DictReader(fh)}


def review_status(row):
    if not row or not (row.get("labeller") or "").strip():
        return "pending"
    return {"yes": "confirmed", "no": "rejected", "unsure": "unsure"}.get((row.get(HUMAN) or "").strip().lower(),
                                                                         "pending")


def write_review(rows, old, path=REVIEW):
    """Rewrite the review sheet: current same-line links, human columns kept; labelled rows never dropped."""
    keys = set()
    out = []
    for r in rows:
        k = (r["parent_report_id"], r["citing_pmcid"], r["ac"])
        keys.add(k)
        prev = old.get(k, {})
        out.append({**r, **{c: prev.get(c, "") for c in (HUMAN, "human_notes", "labeller")}})
    for k, prev in old.items():
        if k not in keys and (prev.get("labeller") or "").strip():
            out.append({c: prev.get(c, "") for c in REVIEW_COLS})
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=REVIEW_COLS)
        w.writeheader()
        w.writerows(out)
    return len(out)


def load_cache():
    cache = {}
    if CACHE.exists():
        for line in CACHE.open(encoding="utf-8"):
            try:
                row = json.loads(line)
            except ValueError:
                continue
            if row.get("engine") == ENGINE_VERSION and row["result"]["status"] in ("ok", "no_methods_section"):
                cache[row["pmcid"]] = row["result"]
    return cache


def save_cache(cache):
    CACHE.parent.mkdir(parents=True, exist_ok=True)
    with CACHE.open("w", encoding="utf-8") as fh:
        for p, res in cache.items():
            fh.write(json.dumps({"pmcid": p, "engine": ENGINE_VERSION, "result": res}, ensure_ascii=False) + "\n")


def main():
    now = datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds")
    reports = json.loads(REPORTS.read_text(encoding="utf-8"))["reports"]
    matcher = ap.Matcher(ap.load_db())

    # 1. citing works per report
    parents = []
    for r in reports:
        oa = r.get("openalex") or {}
        parents.append((r, wid(oa.get("openalex_id")) if oa.get("status") == "ok" else None))

    def fetch(p):
        r, w = p
        if not w:
            return None, "no OpenAlex record"
        try:
            return citing_works(w), None
        except ap.ApiError as e:
            return None, f"OpenAlex unavailable ({e.status})"

    with ThreadPoolExecutor(4) as ex:
        listed = list(ex.map(fetch, parents))

    # 2. engine on every citing PMCID (cached by engine version)
    cache = load_cache()
    todo = sorted({pmcid_of(c) for works, _ in listed for c in (works or []) if pmcid_of(c)} - set(cache))
    with ThreadPoolExecutor(6) as ex:
        for p, res in zip(todo, ex.map(lambda p: engine_result(p, matcher), todo)):
            cache[p] = res
    save_cache(cache)

    # 3. classify, review
    old_review = load_review()
    by_report, review_rows = {}, []
    for (r, w), (works, err) in zip(parents, listed):
        parent_acs = {f["ac"]: f["cell_line"] for f in r["findings"] if f["severity"] != "info"}
        year = (r.get("date") or "")[:4] or None
        entry = {"openalex_id": (r.get("openalex") or {}).get("openalex_id"), "published_year": year,
                 "status": "ok" if works is not None else "unavailable", "note": err,
                 "flagged_lines": sorted(parent_acs.values()), "children": []}
        for c in works or []:
            p = pmcid_of(c)
            child = make_child(c, parent_acs, cache.get(p) if p else None,
                               lambda pm, ac, rid=r["id"]: review_status(old_review.get((rid, pm, ac))))
            for x in child["lines"]:
                review_rows.append({"parent_report_id": r["id"], "parent_title": r.get("title"),
                                    "cell_line": x["cell_line"], "ac": x["ac"], "citing_pmcid": p,
                                    "citing_doi": child["doi"], "citing_title": child["title"],
                                    "citing_europepmc_url": child["europepmc_url"],
                                    "auto_severity": x["severity"], "auto_sentence": x["sentence"]})
            entry["children"].append(child)
        sort_children(entry["children"])
        by_report[r["id"]] = entry
    n_review = write_review(review_rows, old_review)

    # 4. funnel (unique citing papers; a paper citing two reports counts once per stage)
    links = [(rid, c) for rid, e in by_report.items() for c in e["children"]]
    uniq = lambda cs: len({c["openalex_id"] for c in cs})  # noqa: E731
    same = [c for _, c in links if c["group"] == "same_line"]
    reviews = [x["review"] for c in same for x in c["lines"]]
    funnel = {
        "reports": len(reports),
        "reports_with_openalex": sum(1 for _, w in parents if w),
        "reports_cited": sum(1 for e in by_report.values() if e["children"]),
        "citing_links": len(links),
        "citing_papers": uniq([c for _, c in links]),
        "citing_papers_with_pmcid": uniq([c for _, c in links if c["pmcid"]]),
        "citing_papers_methods_read": uniq([c for _, c in links if c["group"] != "not_read"]),
        "citing_papers_same_line": uniq(same),
        "citing_papers_other_line": uniq([c for _, c in links if c["group"] == "other_line"]),
        "same_line_review": {s: reviews.count(s) for s in ("confirmed", "pending", "unsure")},
        "rejected_by_review": sum(1 for _, c in links if c["reason"] == "engine match rejected by human review"),
    }
    out = {
        "schema_version": SCHEMA_VERSION, "generated_at": now, "engine_version": ENGINE_VERSION,
        "sources": {"citations": "OpenAlex API, works?filter=cites:{id} (https://openalex.org/)",
                    "full_text": "Europe PMC REST fullTextXML, Methods section only (https://europepmc.org/)",
                    "review": "data/descendants_review.csv (human labels)"},
        "meaning": "papers that cite a published report, and whether their own Methods name the same listed line; "
                   "a citation is not a transfer of cells",
        "excluded_from_statistics": True,
        "limitations": LIMITATIONS, "funnel": funnel, "by_report": by_report,
    }
    OUT.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"[descendants] {json.dumps(funnel)}", file=sys.stderr)
    print(f"[descendants] -> {OUT}; review sheet: {n_review} rows -> {REVIEW}", file=sys.stderr)


if __name__ == "__main__":
    main()
