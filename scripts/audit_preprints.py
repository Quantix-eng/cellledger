#!/usr/bin/env python3
"""CellLedger backend: scan preprints for misidentified / cross-contaminated cell lines.

Sub-commands
  fetch   Europe PMC -> data/raw/methods_cache.jsonl   (network; resumable; Methods text only)
  scan    cache + data/cell_lines_db.json -> public/reports.json + data/validation_sample_50.csv  (offline)
  lookup  --doi 10.x/y | --pmid 123   audit one paper (network), JSON on stdout
  pdf     FILE.pdf                    audit one uploaded PDF, JSON on stdout

Only the Methods section is scanned (CLAUDE.md section 4). Everything is deterministic:
no model is called to decide a flag.
"""
import argparse
import collections
import csv
import datetime
import hashlib
import html
import json
import os
import random
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DB_PATH = ROOT / "data" / "cell_lines_db.json"
CACHE_PATH = ROOT / "data" / "raw" / "methods_cache.jsonl"      # held-out set (fetched after the rules freeze)
TUNING_PATH = ROOT / "data" / "raw" / "tuning_cache.jsonl"      # papers used to design the rules (never evaluated)
LIT_PATH = ROOT / "data" / "literature_counts.json"
REPORTS_PATH = ROOT / "public" / "reports.json"
SAMPLE_PATH = ROOT / "data" / "validation_sample_50.csv"
METRICS_PATH = ROOT / "data" / "validation_metrics.json"  # written by scripts/evaluate_validation.py
OPENALEX_CACHE_PATH = ROOT / "data" / "raw" / "openalex_cache.jsonl"  # gitignored, 24 h TTL
EPMC = "https://www.ebi.ac.uk/europepmc/webservices/rest"
UA = "CellLedger-hackathon/0.1 (open research tool)"  # generic on purpose, no personal contact
SCHEMA_VERSION = 1
OPENALEX_LABEL = "bibliographic attention, not confirmed reuse"


# ----------------------------------------------------------------------------- HTTP
class ApiError(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status, self.message = status, message


_DEADLINE = [None]  # time.monotonic() value after which no request starts (set by the web engine only)


def set_deadline(seconds):
    """Budget for every http_get that follows (a serverless function has a hard time limit). None = no limit."""
    _DEADLINE[0] = None if seconds is None else time.monotonic() + seconds


def http_get(url, params=None, retries=3, timeout=40, as_json=False):
    if params:
        url += "?" + urllib.parse.urlencode(params)
    last = None
    for i in range(retries):
        left = None if _DEADLINE[0] is None else _DEADLINE[0] - time.monotonic()
        if left is not None and left < 2:
            raise ApiError(504, "time budget exhausted")
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
            with urllib.request.urlopen(req, timeout=timeout if left is None else min(timeout, left)) as r:
                body = r.read()
            return json.loads(body) if as_json else body
        except urllib.error.HTTPError as e:
            if e.code in (404, 400):
                raise ApiError(e.code, f"{e.code} from {urllib.parse.urlsplit(url).netloc}")
            if e.code == 500 and "fullTextXML" in url:  # Europe PMC answers 500 for some texts; do not hammer
                raise ApiError(502, "Europe PMC full text unavailable (500)")
            last = e
        except (urllib.error.URLError, TimeoutError, ConnectionError) as e:
            last = e
        time.sleep(1.5 * (i + 1))
    raise ApiError(502, f"upstream unreachable: {last}")


# ----------------------------------------------------------------------------- database + engine
sys.path.insert(0, str(Path(__file__).resolve().parent))
# Engine selection (docs/ENGINE_V3.md). v2 is production until the v3 switch rule is met on blind labels.
# CELLLEDGER_ENGINE=3 switches the offline scan, the on-demand audit and the citing-papers lookup together.
ENGINE = os.environ.get("CELLLEDGER_ENGINE", "2").strip()
if ENGINE == "3":
    from detector_v3 import (Detector, analyse_blocks, max_sev, norm_text, split_sentences, tier_base,  # noqa: E402
                             SEVERITY_ORDER, ENGINE_VERSION)
else:
    from detector import (Detector, analyse_blocks, max_sev, norm_text, split_sentences, tier_base,  # noqa: E402
                          SEVERITY_ORDER, ENGINE_VERSION)
EXTENDED_METHODS = ENGINE == "3"  # v3 also reads the headings "Experimental" and "Protocol"

Matcher = Detector  # backwards-compatible name


def load_db(path=DB_PATH):
    if not Path(path).exists():
        sys.exit(f"{path} missing. Run scripts/build_cell_lines_db.py first.")
    return json.loads(Path(path).read_text(encoding="utf-8"))


# ----------------------------------------------------------------------------- text extraction
METHOD_TITLE = re.compile(r"\b(methods?|materials|experimental (procedures?|methods?|section|design)|"
                          r"star methods|online methods)\b", re.I)


def ws(text):
    return re.sub(r"\s+", " ", text or "").strip()


# Engine v3 only (decision 2026-12-13, docs/ENGINE_V3.md): of 40 held-out papers with no Methods heading, 38 were
# reviews, editorials or notices; the 2 experimental papers titled their section "Experimental" and "Protocol".
# Text outside Methods is still never scanned.
METHOD_TITLE_V3 = re.compile(r"^\s*(?:[\dIVX]+\.?\s*)?(?:experimental(?:\s+(?:section|part|details))?|protocols?)\s*$",
                             re.I)


def is_methods_sec(sec, extended=False):
    t = sec.find("title")
    title = ws("".join(t.itertext())) if t is not None else ""
    st = (sec.get("sec-type") or "").lower()
    if "result" in title.lower():
        return False, title
    return bool(re.search(r"method|experimental|materials", st) or METHOD_TITLE.search(title)
                or (extended and METHOD_TITLE_V3.search(title))), title


def collect_blocks(el, path, out):
    for ch in el:
        tag = ch.tag
        if tag == "title":
            continue
        if tag == "sec":
            t = ch.find("title")
            collect_blocks(ch, path + [ws("".join(t.itertext())) if t is not None else ""], out)
        elif tag == "table-wrap":
            for tr in ch.iter("tr"):
                cells = [ws("".join(c.itertext())) for c in tr if c.tag in ("td", "th")]
                row = " | ".join(c for c in cells if c)
                if row:
                    out.append({"section": " > ".join(p for p in path if p), "text": row, "kind": "table"})
        elif tag in ("fig", "ref-list", "supplementary-material", "graphic"):
            continue
        else:
            txt = ws("".join(ch.itertext()))
            if txt:
                out.append({"section": " > ".join(p for p in path if p), "text": txt, "kind": "p"})


def extract_methods(root, extended=None):
    """Return (blocks, status). status: ok | no_body | no_methods_section.
    extended: engine v3 section titles; None follows the selected engine (EXTENDED_METHODS)."""
    extended = EXTENDED_METHODS if extended is None else extended
    body = root.find(".//body")
    if body is None:
        return [], "no_body"
    blocks = []

    def walk(sec_parent):
        for sec in sec_parent.findall("sec"):
            ok, title = is_methods_sec(sec, extended)
            if ok:
                collect_blocks(sec, [title], blocks)
            else:
                walk(sec)
    walk(body)
    return blocks, ("ok" if blocks else "no_methods_section")


def body_text_blocks(root):
    body = root.find(".//body")
    if body is None:
        return []
    out = []
    for p in body.iter("p"):
        t = ws("".join(p.itertext()))
        if t:
            out.append(t)
    return out


# ----------------------------------------------------------------------------- analysis
def whole_text_hits(blocks, matcher):
    hits = {}
    for t in blocks:
        for s in split_sentences(t):
            for h in matcher.find(s):
                hits[h["ac"]] = h["alias"]
    return hits


# ----------------------------------------------------------------------------- OpenAlex
# Citation exposure: OpenAlex cited_by_count for the paper itself, looked up by DOI, then PMID,
# then PMCID. It is a snapshot (retrieved_at) of bibliographic attention, never proof of reuse.
# Single-work lookups need no key; OPENALEX_API_KEY (optional, from the environment) raises quotas.
# No e-mail is sent to OpenAlex (privacy rule, CLAUDE.md).
OPENALEX_API = "https://api.openalex.org/works/"
OPENALEX_CACHE_TTL_H = 24


def _openalex_keys(doi=None, pmid=None, pmcid=None):
    keys = []
    if doi:
        d = re.sub(r"^(https?://(dx\.)?doi\.org/|doi:)", "", doi.strip(), flags=re.I).lower()
        if d:
            keys.append(("doi", "https://doi.org/" + d))
    if pmid and re.fullmatch(r"\d{1,9}", str(pmid).strip()):
        keys.append(("pmid", "pmid:" + str(pmid).strip()))
    if pmcid and re.fullmatch(r"(?i)(PMC)?\d{1,9}", str(pmcid).strip()):
        p = str(pmcid).strip().upper()
        keys.append(("pmcid", "pmcid:" + (p if p.startswith("PMC") else "PMC" + p)))
    return keys


def openalex_attention(doi=None, pmid=None, pmcid=None, cache=None):
    """Return the citation-exposure block of a report. Never raises."""
    now = datetime.datetime.now(datetime.timezone.utc)
    base = {"cited_by_count": None, "label": OPENALEX_LABEL, "source": "OpenAlex", "openalex_id": None,
            "matched_by": None, "retrieved_at": now.isoformat(timespec="seconds")}
    keys = _openalex_keys(doi, pmid, pmcid)
    if not keys:
        return {**base, "status": "no_identifier"}
    ck = "|".join(k for _, k in keys)
    if cache is not None and ck in cache:
        hit = cache[ck]
        age = now - datetime.datetime.fromisoformat(hit["retrieved_at"])
        if hit["status"] in ("ok", "not_indexed") and age < datetime.timedelta(hours=OPENALEX_CACHE_TTL_H):
            return hit
    params = {"select": "id,cited_by_count"}
    if os.environ.get("OPENALEX_API_KEY"):
        params["api_key"] = os.environ["OPENALEX_API_KEY"]
    out = {**base, "status": "not_indexed"}
    for kind, key in keys:
        try:
            d = http_get(OPENALEX_API + urllib.parse.quote(key, safe="/:"), params, retries=3, timeout=20,
                         as_json=True)
        except ApiError as e:
            if e.status in (404, 400):  # not in OpenAlex under this identifier: try the next one
                continue
            out = {**base, "status": "unavailable", "error": e.message}
            break
        if isinstance(d.get("cited_by_count"), int):
            out = {**base, "status": "ok", "cited_by_count": d["cited_by_count"], "openalex_id": d.get("id"),
                   "matched_by": kind}
            break
    if cache is not None:
        cache[ck] = out
    return out


def load_openalex_cache(path=None):
    path = path or OPENALEX_CACHE_PATH
    cache = {}
    if path.exists():
        for line in path.open(encoding="utf-8"):
            try:
                row = json.loads(line)
                cache[row["key"]] = row["value"]
            except (ValueError, KeyError):
                continue
    return cache


def save_openalex_cache(cache, path=None):
    path = path or OPENALEX_CACHE_PATH
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as f:
        for k, v in cache.items():
            f.write(json.dumps({"key": k, "value": v}, ensure_ascii=False) + "\n")


def add_openalex(reports, cache=None, workers=4):
    with ThreadPoolExecutor(workers) as ex:
        res = ex.map(lambda r: openalex_attention(r.get("doi"), r.get("pmid"), r.get("pmcid"), cache), reports)
        for r, oa in zip(reports, res):
            r["openalex"] = oa
    return collections.Counter(r["openalex"]["status"] for r in reports)


# ----------------------------------------------------------------------------- fetch
def epmc_search(query, limit, page=100):
    cursor, got = "*", []
    while len(got) < limit:
        d = http_get(EPMC + "/search", {"query": query, "format": "json", "pageSize": page,
                                        "resultType": "core", "cursorMark": cursor}, as_json=True)
        res = d.get("resultList", {}).get("result", [])
        got += res
        nxt = d.get("nextCursorMark")
        if not res or not nxt or nxt == cursor:
            break
        cursor = nxt
    return got[:limit]


def rec_meta(r, selection):
    is_pre = r.get("source") == "PPR"
    return {"id": r.get("id"), "ft_id": r.get("id") if is_pre else r.get("pmcid"),
            "source": r.get("source"), "doc_type": "preprint" if is_pre else "journal_article",
            "doi": r.get("doi"), "pmid": r.get("pmid"), "pmcid": r.get("pmcid"),
            "title": ws(r.get("title", "")), "date": r.get("firstPublicationDate"),
            "server": (r.get("bookOrReportDetails") or {}).get("publisher") or r.get("journalTitle"),
            "license": r.get("license"), "selection": selection}


def rec_from_xml(meta, xml, matcher):
    """JATS XML (Europe PMC or NCBI PMC, same format) -> record with Methods blocks."""
    try:
        root = ET.fromstring(xml)
    except ET.ParseError:
        return {**meta, "status": "xml_parse_error", "blocks": [], "whole_text_hits": {}}
    blocks, status = extract_methods(root)
    return {**meta, "status": status, "blocks": blocks,
            "whole_text_hits": whole_text_hits(body_text_blocks(root), matcher)}


def fetch_one(meta, matcher):
    if not meta.get("ft_id"):
        return {**meta, "status": "no_fulltext_id", "blocks": [], "whole_text_hits": {}}
    try:
        xml = http_get(f"{EPMC}/{meta['ft_id']}/fullTextXML", retries=2, timeout=60)
    except ApiError as e:
        return {**meta, "status": f"fulltext_unavailable_{e.status}", "blocks": [], "whole_text_hits": {}}
    return rec_from_xml(meta, xml, matcher)


# NCBI E-utilities serve the same PMC JATS XML in under a second where Europe PMC took 20-66 s or failed
# (measured 2026-12-12). Used only by the on-demand web audit, as the first try for journal articles with a
# PMCID. The offline scan still reads Europe PMC only.
NCBI_EFETCH = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi"


def fetch_one_fast(meta, matcher):
    """NCBI PMC first (PMCID known), Europe PMC otherwise or when NCBI has no usable body."""
    pmcid = meta.get("pmcid")
    if pmcid and re.fullmatch(r"PMC\d{1,9}", pmcid):
        try:
            xml = http_get(NCBI_EFETCH, {"db": "pmc", "id": pmcid, "rettype": "xml", "retmode": "xml", "tool": "cellledger"},
                           retries=2, timeout=15)
            rec = rec_from_xml(meta, xml, matcher)
            if rec["status"] == "ok":
                rec["fulltext_source"] = "NCBI PMC"
                return rec
        except ApiError:
            pass  # fall back to Europe PMC below
    rec = fetch_one(meta, matcher)
    rec["fulltext_source"] = "Europe PMC"
    return rec


JOURNALS = "SRC:MED AND OPEN_ACCESS:Y AND HAS_FT:Y"
PREPRINTS = 'SRC:PPR AND OPEN_ACCESS:Y AND HAS_FT:Y AND (PUBLISHER:"bioRxiv" OR PUBLISHER:"medRxiv")'
WET = '("cell line" OR "cell lines" OR "cultured cells" OR "cell culture")'
COUNT_NAMES = ["L-02", "HL-7702", "SMMC-7721", "BT-20", "HEp-2", "Chang liver", "MDA-MB-435", "U-87 MG"]


def months_between(d0, d1):
    y, m, out = d0.year, d0.month, []
    while (y, m) <= (d1.year, d1.month):
        first = datetime.date(y, m, 1)
        last = min(datetime.date(y + (m == 12), (m % 12) + 1, 1) - datetime.timedelta(days=1), d1)
        out.append((first, last))
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    return out


def hit_count(q):
    return http_get(EPMC + "/search", {"query": q, "format": "json", "pageSize": 1, "resultType": "idlist"},
                    as_json=True).get("hitCount")


def literature_counts(today):
    """Reproducible full-text MENTION counts (not uses) from Europe PMC, 2025-01-01 .. today."""
    span = f"FIRST_PDATE:[2025-01-01 TO {today}]"
    jobs = {(src, n): f'{q} AND {span} AND "{n}"' for src, q in (("journals", JOURNALS), ("preprints", PREPRINTS))
            for n in COUNT_NAMES}
    jobs.update({(src, "_all_fulltext"): f"{q} AND {span}" for src, q in (("journals", JOURNALS), ("preprints", PREPRINTS))})
    with ThreadPoolExecutor(6) as ex:
        res = dict(zip(jobs, ex.map(hit_count, jobs.values())))
    return {"measured_on": str(today), "source": "Europe PMC REST search, hitCount",
            "meaning": "number of open-access full-text records whose text mentions the name; a mention is not "
                       "proof of use (it can be a citation or a critique)",
            "queries": {f"{a}|{b}": q for (a, b), q in jobs.items()},
            "counts": {f"{a}|{b}": res[(a, b)] for (a, b) in jobs}}


def cmd_fetch(a):
    db = load_db()
    matcher = Matcher(db)
    CACHE_PATH.parent.mkdir(parents=True, exist_ok=True)
    done = set()
    for path in (CACHE_PATH, TUNING_PATH):  # never re-fetch, and never put a tuning paper in the held-out set
        if path.exists():
            done |= {json.loads(line)["id"] for line in path.open(encoding="utf-8")}
    today = datetime.date.today()
    jobs = []
    for first, last in months_between(datetime.date(2025, 1, 1), today):
        dates = f"FIRST_PDATE:[{first} TO {last}]"
        jobs.append((f"{JOURNALS} AND {WET} AND {dates}", a.per_month_journals, "general"))
        jobs.append((f"{PREPRINTS} AND {WET} AND {dates}", a.per_month_preprints, "general"))
    for name in a.targeted:
        for base in (JOURNALS, PREPRINTS):
            jobs.append((f'{base} AND FIRST_PDATE:[2025-01-01 TO {today}] AND "{name}"', a.per_target,
                         f"targeted:{name}"))
    todo = []
    with ThreadPoolExecutor(a.workers) as ex:
        for (q, n, sel), res in zip(jobs, ex.map(lambda j: epmc_search(j[0], j[1], page=max(j[1], 1)), jobs)):
            todo += [rec_meta(r, sel) for r in res]
    uniq = {}
    for t in todo:
        if t["id"] not in done and t["id"] not in uniq:
            uniq[t["id"]] = t
    print(f"[fetch] {len(todo)} candidates, {len(uniq)} new ({len(done)} excluded: cached or tuning)", file=sys.stderr)
    if a.counts:
        LIT_PATH.write_text(json.dumps(literature_counts(today), indent=1) + "\n", encoding="utf-8")
        print(f"[fetch] literature counts -> {LIT_PATH}", file=sys.stderr)
    n = 0
    with CACHE_PATH.open("a", encoding="utf-8") as out, ThreadPoolExecutor(a.workers) as ex:
        for rec in ex.map(lambda t: fetch_one(t, matcher), list(uniq.values())):
            out.write(json.dumps(rec, ensure_ascii=False) + "\n")
            n += 1
            if n % 20 == 0:
                out.flush()
                print(f"[fetch] {n}/{len(uniq)}", file=sys.stderr)
    print(f"[fetch] done: {n} papers appended to {CACHE_PATH}", file=sys.stderr)


# ----------------------------------------------------------------------------- reports
def slug(rec):
    return re.sub(r"[^A-Za-z0-9_.-]", "_", rec.get("id") or hashlib.sha1((rec.get("doi") or rec.get("title", "")).encode()).hexdigest()[:10])


def build_report(rec, matcher, with_openalex=False):
    findings, stats = analyse_blocks(rec["blocks"], matcher)
    doi = rec.get("doi")
    rep = {
        "id": slug(rec), "europepmc_id": rec.get("id"), "doi": doi, "pmid": rec.get("pmid"), "pmcid": rec.get("pmcid"),
        "title": ws(re.sub(r"<[^>]+>", "", html.unescape(html.unescape(rec.get("title") or "")))),
        "server": rec.get("server"), "date": rec.get("date"),
        "url": (f"https://doi.org/{doi}" if doi else None),
        "selection": rec.get("selection"), "methods_status": rec["status"],
        "severity": max_sev(findings), "findings": findings, "stats": stats,
    }
    if with_openalex:
        rep["openalex"] = openalex_attention(doi, rec.get("pmid"), rec.get("pmcid"))
    return rep


HUMAN_USE = "human_label_uses_problematic_line (yes/no/unsure)"
HUMAN_STR = "human_label_str_claim_contradiction (yes/no/na)"


def load_human_review():
    """Human labels from data/validation_sample_50.csv, keyed by Europe PMC id. Never written by an agent."""
    if not SAMPLE_PATH.exists():
        return {}
    with SAMPLE_PATH.open(encoding="utf-8-sig") as fh:
        rows = [r for r in csv.DictReader(fh) if (r.get("labeller") or "").strip()]
    return {r["europepmc_id"]: {"use": (r.get(HUMAN_USE) or "").strip().lower(),
                                "str": (r.get(HUMAN_STR) or "").strip().lower(),
                                "sample_id": r["sample_id"]} for r in rows}


def apply_human_review(reports, review):
    """Publication filter, applied AFTER the frozen engine (its rules and the statistics are unchanged):
    - a detection a human labelled 'no' (the named line is not experimental material) is not published;
    - an IMPOSSIBLE_STR_CLAIM a human labelled 'no' (not a contradiction) is removed from that finding,
      and the finding falls back to its tier severity (the engine's own rule without an STR claim).
    Returns the reports to publish and a log of what changed, published in meta.human_review."""
    out, excluded, str_removed = [], [], []
    for r in reports:
        h = review.get(r["europepmc_id"])
        detected = r["severity"] not in ("none", "info")
        if h and detected and h["use"] == "no":
            excluded.append({"id": r["id"], "sample_id": h["sample_id"],
                             "reason": "human reviewer: the named line is not used as experimental material"})
            continue
        if h and h["str"] == "no":
            for f in r["findings"]:
                if "IMPOSSIBLE_STR_CLAIM" not in f["flags"]:
                    continue
                f["flags"] = [x for x in f["flags"] if x != "IMPOSSIBLE_STR_CLAIM"]
                f["str_claim"] = None
                sev = tier_base(f["tier"])
                if "LOW_CONFIDENCE" in f["flags"]:  # same downgrade as the detector
                    sev = SEVERITY_ORDER[max(2, SEVERITY_ORDER.index(sev) - 1)]
                f["severity"] = sev
                str_removed.append({"id": r["id"], "sample_id": h["sample_id"], "cell_line": f["cell_line"],
                                    "reason": "human reviewer: the STR sentence is not a contradiction"})
            r["findings"].sort(key=lambda x: -SEVERITY_ORDER.index(x["severity"]))
            r["severity"] = max_sev(r["findings"])
        out.append(r)
    return out, {"source": "data/validation_sample_50.csv (human labels, held-out papers)",
                 "excluded_false_positives": excluded, "str_flag_removed": str_removed}


def cmd_scan(a):
    db = load_db()
    matcher = Matcher(db)
    recs = []
    for path, dataset in ((TUNING_PATH, "tuning"), (CACHE_PATH, "heldout")):
        if path.exists():
            recs += [{**json.loads(l), "dataset": dataset} for l in path.open(encoding="utf-8")]
    if not recs:
        sys.exit("No cache: run `fetch` first.")
    by_id = {}
    for r in recs:  # a paper present twice keeps its first (tuning) label
        by_id.setdefault(r["id"], r)
    recs = list(by_id.values())
    reports_all = []
    for r in recs:
        rep = build_report(r, matcher)
        rep["dataset"], rep["doc_type"] = r["dataset"], r.get("doc_type", "preprint")
        reports_all.append(rep)
    held = [r for r in reports_all if r["dataset"] == "heldout"]
    status = collections.Counter((r["dataset"], r["doc_type"], r["methods_status"]) for r in reports_all)
    sev_count = collections.Counter(r["severity"] for r in held)
    tier_count = collections.Counter(f["tier"] for r in held for f in r["findings"] if f["severity"] != "info")
    name_count = collections.Counter(f["cell_line"] for r in held for f in r["findings"] if f["severity"] != "info")
    rejected = collections.Counter()
    for r in held:
        rejected.update(r["stats"].get("candidates_rejected", {}))
    lit = json.loads(LIT_PATH.read_text()) if LIT_PATH.exists() else None
    meta = {
        "schema_version": SCHEMA_VERSION, "engine_version": ENGINE_VERSION,
        "generated_at": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
        "key_phrase": "After the headlines",
        "subtitle": "Open-Access Literature & Preprint Integrity Auditor",
        "database": {k: db["meta"][k] for k in ("sources", "counts", "attribution")},
        "scan": {
            "source": "Europe PMC REST: open-access journal articles (SRC:MED, full text) and bioRxiv/medRxiv "
                      "preprints (SRC:PPR, full text), first published 2025-01-01 to today",
            "datasets": {"tuning": "papers used to design the rules (Incident 1); not published in the ledger "
                                   "and excluded from every statistic",
                         "heldout": "papers fetched after the rules were frozen (commit 9ff0f42); statistics and "
                                    "the validation sample come only from here"},
            "sampling": "general = per calendar month, the first N Europe PMC results (default relevance ranking) for "
                        "papers mentioning cell lines or cell culture; targeted = search by line name, used for the "
                        "ledger and demos only, never for statistics",
            "papers_by_dataset_type_status": {"|".join(k): v for k, v in sorted(status.items())},
            "heldout_severity": dict(sev_count), "heldout_flagged_by_tier": dict(tier_count),
            "heldout_candidates_rejected_by_rule": dict(rejected.most_common()),
            "most_flagged_lines": dict(name_count.most_common(15)),
        },
        "literature_counts": lit,
        "honesty": {
            "incident_1": "Engine v1 flagged 122 of 403 papers (30%), mostly false positives such as 'horse serum', "
                          "'HEK 293T' read as the ICLAC line HEK, '[19]' read as JHU-019, 'T1' time points and "
                          "'GmbH & Co.'. Rules were rewritten (engine v2), frozen, and evaluated on new papers. "
                          "Details: docs/INCIDENT_01_FAUX_POSITIFS.md",
            "coverage": "Europe PMC holds full text for only about 7% of bioRxiv/medRxiv preprints, 1-2 months late; "
                        "journal articles are the main source.",
            "precision_recall": (json.loads(METRICS_PATH.read_text(encoding="utf-8")) if METRICS_PATH.exists()
                                 else "Not measured yet: pending human labels on data/validation_sample_50.csv."),
        },
        "limitations": [
            "Only the Methods section is scanned; lines named only in Results, figure legends or supplements are missed.",
            "Papers without full-text XML or without a recognisable Methods section are not scanned.",
            "A detection is a name match with cell-line evidence, not proof that the lab used the contaminated stock.",
            "Short names (5 characters or fewer) need strong evidence (source, cell noun with culture context, RRID): "
            "some real uses are missed by design.",
            "IMPOSSIBLE_STR_CLAIM is a contradiction candidate to review: STR may have been used to find the problem.",
            "Citation exposure is the OpenAlex cited_by_count of the paper itself, a dated snapshot of "
            + OPENALEX_LABEL + ". Papers from 2025-2026 have had little time to be cited; OpenAlex may count a "
            "preprint and its journal version as two works.",
            "The general sample takes Europe PMC's top-ranked results per month, not a uniform random sample.",
        ],
    }
    # Only held-out papers are published (tuning papers shaped the rules). Statistics above use the raw
    # engine output; the human review below only decides what the public ledger shows.
    publishable, human_review = apply_human_review(json.loads(json.dumps(held)), load_human_review())
    meta["human_review"] = human_review
    keep = [r for r in publishable if r["severity"] != "none"]
    keep.sort(key=lambda r: (SEVERITY_ORDER.index(r["severity"]), r["date"] or ""), reverse=True)
    clean = [r for r in publishable if r["severity"] == "none" and r["methods_status"] == "ok"
             and r["selection"] == "general"][:3]
    published = keep + clean
    if a.no_openalex:
        meta["openalex"] = {"status": "skipped"}
    else:  # every published report gets the line, not only flagged ones (user decision 2026-12-12)
        oa_cache = load_openalex_cache()
        oa_status = add_openalex(published, oa_cache)
        save_openalex_cache(oa_cache)
        meta["openalex"] = {"source": "OpenAlex API, works/{doi|pmid|pmcid}, field cited_by_count",
                            "label": OPENALEX_LABEL, "status": dict(oa_status),
                            "retrieved_at": max((r["openalex"]["retrieved_at"] for r in published), default=None)}
    meta["demo_candidates"] = pick_demos(keep, clean)
    meta["concept_stats"] = concept_stats(held)
    for r in keep + clean:  # keep the public file light
        r["stats"].pop("reject_examples", None)
    REPORTS_PATH.parent.mkdir(parents=True, exist_ok=True)
    REPORTS_PATH.write_text(json.dumps({"meta": meta, "reports": keep + clean}, ensure_ascii=False, indent=1) + "\n",
                            encoding="utf-8")
    write_sample([r for r in recs if r["dataset"] == "heldout"], held, a.seed)
    print(json.dumps({"reports_written": len(keep) + len(clean), "heldout_severity": dict(sev_count),
                      "status": meta["scan"]["papers_by_dataset_type_status"], "heldout_by_tier": dict(tier_count),
                      "most_flagged_lines": dict(name_count.most_common(15)),
                      "demo_candidates": meta["demo_candidates"], "concept_stats": meta["concept_stats"]}, indent=1))


def wilson(k, n, z=1.96):
    if n == 0:
        return [None, None]
    p = k / n
    d = 1 + z * z / n
    c = (p + z * z / (2 * n)) / d
    h = z * ((p * (1 - p) / n + z * z / (4 * n * n)) ** 0.5) / d
    return [round(max(0, c - h), 4), round(min(1, c + h), 4)]


def concept_stats(reports):
    """Yield of the detector on the GENERAL sample only (targeted searches would inflate it)."""
    g = [r for r in reports if r["selection"] == "general"]
    ok = [r for r in g if r["methods_status"] == "ok"]
    live = lambda r, pred: any(pred(f) for f in r["findings"] if f["severity"] != "info")
    defs = {
        "any_flagged_line": lambda f: True,
        "table1_line_not_homonym": lambda f: f["tier"] == "CRITICAL_NO_STOCK" and not f["needs_verification"],
        "table1_line_any": lambda f: f["tier"] == "CRITICAL_NO_STOCK",
        "table2_line": lambda f: f["tier"] == "ACTIONABLE_REPLACEMENT",
        "cellosaurus_only_line": lambda f: f["tier"] == "CELLOSAURUS_CONTAMINATED",
        "impossible_str_claim": lambda f: "IMPOSSIBLE_STR_CLAIM" in f["flags"],
    }
    out = {"papers_general_sample": len(g), "papers_with_readable_methods": len(ok),
           "denominator_note": "papers with a readable Methods section", "measures": {}}
    for name, pred in defs.items():
        k = sum(live(r, pred) for r in ok)
        out["measures"][name] = {"papers": k, "papers_scanned_per_detection": round(len(ok) / k, 1) if k else None,
                                 "rate": round(k / len(ok), 4) if ok else None, "wilson95": wilson(k, len(ok))}
    return out


def pick_demos(flagged, clean):
    def first(pred):
        return next((r["id"] for r in flagged if pred(r)), None)
    names = lambda r: {f["cell_line"] for f in r["findings"] if f["severity"] != "info"}
    return {
        "l02_or_smmc7721": first(lambda r: names(r) & {"L-02", "SMMC-7721"}),
        "table2_bt20": first(lambda r: "BT-20" in names(r)),
        "false_positive_avoided": first(lambda r: r["severity"] == "info"),
        "clean_paper": clean[0]["id"] if clean else None,
    }


def write_sample(recs, reports, seed):
    """~50 rows from the HELD-OUT set only. Strata are reported separately when computing precision/recall:
    A1 general-sample detections, A2 targeted-search detections (unseen papers, biased to the searched names),
    B general papers where a listed name appears outside Methods but nothing was flagged (recall check),
    C general papers with no hit at all (control)."""
    if SAMPLE_PATH.exists():
        with SAMPLE_PATH.open(encoding="utf-8-sig") as fh:
            labelled = any((row.get("labeller") or "").strip() for row in csv.DictReader(fh))
        if labelled:
            print(f"[sample] {SAMPLE_PATH.name} already holds human labels: not overwritten")
            return
    rnd = random.Random(seed)
    by_id = {slug(r): r for r in recs}
    ok = [r for r in reports if r["methods_status"] == "ok"]
    det = lambda r: r["severity"] not in ("none", "info")
    gen = [r for r in ok if r["selection"] == "general"]
    A1 = [r for r in gen if det(r)]
    A2 = [r for r in ok if r["selection"].startswith("targeted") and det(r)]
    B = [r for r in gen if not det(r) and by_id[r["id"]]["whole_text_hits"]]
    C = [r for r in gen if r["severity"] == "none" and not by_id[r["id"]]["whole_text_hits"]]
    pick = lambda L, n: rnd.sample(L, max(0, min(n, len(L))))
    chosen = [("A1_general_detection", r) for r in pick(A1, 25)]
    chosen += [("A2_targeted_detection", r) for r in pick(A2, 38 - len(chosen))]
    chosen += [("B_name_outside_methods_not_flagged", r) for r in pick(B, 8)]
    chosen += [("C_no_hit_control", r) for r in pick(C, 50 - len(chosen))]
    SAMPLE_PATH.parent.mkdir(parents=True, exist_ok=True)
    with SAMPLE_PATH.open("w", newline="", encoding="utf-8") as fh:
        w = csv.writer(fh)
        w.writerow(["sample_id", "stratum", "doc_type", "europepmc_id", "doi", "title", "url", "auto_severity",
                    "auto_confidence", "auto_flags", "auto_cell_lines", "auto_matched_text", "auto_evidence_type",
                    "auto_first_sentence", "name_hits_outside_methods",
                    "human_label_uses_problematic_line (yes/no/unsure)",
                    "human_label_str_claim_contradiction (yes/no/na)", "human_notes", "labeller"])
        for i, (st, r) in enumerate(chosen, 1):
            f = [x for x in r["findings"] if x["severity"] != "info"] or r["findings"]
            ev = f[0]["evidence"][0] if f else {}
            outside = ", ".join(sorted(set(by_id[r["id"]]["whole_text_hits"].values())))
            w.writerow([i, st, r.get("doc_type"), r["europepmc_id"], r["doi"], r["title"], r["url"], r["severity"],
                        f[0]["confidence"] if f else "", ";".join(sorted({fl for x in f for fl in x["flags"]})),
                        ";".join(x["cell_line"] for x in f), ev.get("matched_text", ""), ev.get("evidence_type", ""),
                        ev.get("sentence", "")[:300], outside, "", "", "", ""])
    counts = collections.Counter(st for st, _ in chosen)
    print(f"[scan] validation sample: {len(chosen)} rows {dict(counts)} -> {SAMPLE_PATH}", file=sys.stderr)


# ----------------------------------------------------------------------------- single paper / PDF
def resolve_record(doi=None, pmid=None, pmcid=None, ppr=None):
    if ppr:
        ppr = ppr.strip().upper()
        if not re.fullmatch(r"PPR\d{3,12}", ppr):
            raise ApiError(400, "Invalid preprint id. Expected something like PPR123456.")
        q = f"EXT_ID:{ppr} AND SRC:PPR"
    elif pmcid:
        pmcid = pmcid.strip().upper()
        if not re.fullmatch(r"PMC\d{1,9}", pmcid):
            raise ApiError(400, "Invalid PMCID. Expected something like PMC1234567.")
        q = f"PMCID:{pmcid}"
    elif doi:
        doi = doi.strip().lower()
        doi = re.sub(r"^(https?://(dx\.)?doi\.org/|doi:)", "", doi)
        if not re.fullmatch(r"10\.\d{4,9}/[^\s\"\\]{1,200}", doi):
            raise ApiError(400, "Invalid DOI. Expected something like 10.1101/2025.01.01.123456.")
        q = f'DOI:"{doi}"'
    else:
        pmid = (pmid or "").strip()
        if not re.fullmatch(r"\d{1,9}", pmid):
            raise ApiError(400, "Invalid PMID. Expected digits only.")
        q = f"EXT_ID:{pmid} AND SRC:MED"
    res = epmc_search(q, 5, page=5)  # pageSize 100 made this call 5-10 s slower for no benefit
    # the search is fuzzy: keep only a record that really carries the requested identifier
    if ppr:
        res = [r for r in res if str(r.get("id") or "").upper() == ppr]
    elif pmcid:
        res = [r for r in res if (r.get("pmcid") or "").upper() == pmcid]
    elif doi:
        res = [r for r in res if (r.get("doi") or "").lower() == doi]
    else:
        res = [r for r in res if str(r.get("pmid") or "") == pmid]
    if not res:
        raise ApiError(404, "Paper not found in Europe PMC.")
    # prefer a record with full text
    res.sort(key=lambda r: (r.get("hasFullText", r.get("inEPMC", "N")) != "Y"))
    r = res[0]
    meta = rec_meta(r, "on_demand")
    ft_id = r.get("pmcid") or r.get("id")
    if meta["source"] == "MED" and not r.get("pmcid"):
        raise ApiError(422, "No open full text available for this paper. Upload the PDF instead.")
    meta["id"] = ft_id
    return meta


def cmd_lookup(a):
    try:
        matcher = Matcher(load_db())
        meta = resolve_record(a.doi, a.pmid)
        rec = fetch_one(meta, matcher)
        if rec["status"] != "ok":
            raise ApiError(422, f"Could not read a Methods section ({rec['status']}). Upload the PDF instead.")
        print(json.dumps(build_report(rec, matcher, with_openalex=True), ensure_ascii=False, indent=1))
    except ApiError as e:
        print(json.dumps({"error": e.message, "status": e.status}))
        sys.exit(1)


# Methods headings in text extracted from a PDF. Mirrored in lib/pdf-methods.ts (browser): change both.
# 2026-12-13: wider list (singular "Material", "& ", protocols, patients/subjects, methodology, online methods)
# after bioRxiv PDFs failed on "Materials and Protocols"; more end headings so Methods stops earlier.
_PDF_HEAD = (r"materials? (?:and|&) methods|methods (?:and|&) materials?|materials? (?:and|&) protocols|"
             r"methods (?:and|&) protocols|(?:patients|subjects|participants) (?:and|&) methods|methods|"
             r"experimental procedures?|experimental methods|experimental section|methodology|online methods|"
             r"star\s*\u2605?\s*methods")
_PDF_TAIL = (r"results|results (?:and|&) discussion|discussion|references|bibliography|acknowledg(?:e)?ments?|"
             r"conclusions?|data availability(?: statement)?|author contributions?|funding|competing interests?|"
             r"conflicts? of interests?|figure legends|supplementary (?:information|materials?|figures?)")
# A margin line number may survive next to a heading ("75 2. Materials and Methods", "2. Materials and Methods 75"):
# the heading is still recognised.
_LN_BEFORE = r"(?:\d{1,4}\s*)?"
_LN_AFTER = r"(?:\s*\d{1,4})?"  # pdf.js may glue it: "Materials and methods140"
PDF_START = re.compile(rf"^\s*{_LN_BEFORE}(?:\d+[.)]?\s*)?(?:{_PDF_HEAD})\s*[.:]?{_LN_AFTER}\s*$", re.I | re.M)
PDF_END = re.compile(rf"^\s*{_LN_BEFORE}(?:\d+[.)]?\s*)?(?:{_PDF_TAIL})\s*[.:]?{_LN_AFTER}\s*$", re.I | re.M)

_LEAD_DIGITS = re.compile(r"^\s*(\d+)")
_TRAIL_DIGITS = re.compile(r"(\d+)\s*$")


def _edge_options(line, lead):
    """Possible line numbers at one edge of a line: (value, cut), longest first. A number set apart by a space
    is taken whole ("... overall 40"). Only a number glued to the text ("METHODS19", "CO2" + "27" = "CO227")
    may be split, since part of it can belong to the text."""
    m = (_LEAD_DIGITS.match if lead else _TRAIL_DIGITS.search)(line)
    if not m:
        return []
    ds = m.group(1)
    glued = (m.end(1) < len(line) and not line[m.end(1)].isspace()) if lead else \
            (m.start(1) > 0 and not line[m.start(1) - 1].isspace())
    sizes = range(min(4, len(ds)), 0, -1) if glued else ([len(ds)] if len(ds) <= 4 else [])
    if lead:
        return [(int(ds[:k]), m.start(1) + k) for k in sizes if int(ds[:k]) > 0]
    return [(int(ds[-k:]), m.end(1) - k) for k in sizes if int(ds[-k:]) > 0]


def _follows(a, b):
    return 1 <= b - a <= 3


def _confirmed(options, i, v):
    """A start or a restart at value v on line i counts only if the next numbered lines continue it
    (a page number alone at the top of a page, or a footnote mark, does not restart the numbering).
    Only whole numbers confirm: with pdf.js every line number is glued ("affect54"), and its last digit alone
    ("4") must not confirm a page number "3"."""
    cur, seen = v, 0
    for opts in options[i + 1:i + 6]:
        nxt = next((w for w, _ in opts[:1] if _follows(cur, w)), None)
        if nxt is None:
            continue
        cur, seen = nxt, seen + 1
        if seen == 2:
            return True
    return False


def _in_sequence(options):
    """Chooses, line by line, the candidate that continues the numbering (step 1-3). When none does, a candidate
    confirmed by the next numbered lines starts or resyncs the sequence: front matter (affiliation marks "1", "2",
    "1. Department...") can start a false sequence that the real line numbers must be able to take over.
    Returns the cut position per line, or None. A number that does not fit stays."""
    chosen, last = [None] * len(options), None
    for i, opts in enumerate(options):
        pick = next(((v, cut) for v, cut in opts if last is not None and _follows(last, v)), None) or \
            next(((v, cut) for v, cut in opts if _confirmed(options, i, v)), None)
        if pick:
            last, chosen[i] = pick
    return chosen


def _numbered(chosen, total):
    """Enough lines carry an in-sequence number to call the text line-numbered."""
    k = sum(c is not None for c in chosen)
    return k >= 20 and k >= 0.5 * total


def strip_line_numbers(text):
    """Removes the line numbers that preprint servers print in the margin (bioRxiv: "MATERIALS AND METHODS 19",
    "14 Materials and Methods", pdf.js: "MATERIALS AND METHODS19"). Only when the text is line-numbered, and
    only numbers that follow the numbering, so a number that belongs to the text ("at 37", "HEK293") stays."""
    lines = text.split("\n")
    idx = [i for i, l in enumerate(lines) if l.strip()]
    trail = _in_sequence([_edge_options(lines[i], False) for i in idx])
    if _numbered(trail, len(idx)):
        for j, i in enumerate(idx):
            if trail[j] is not None:
                lines[i] = lines[i][:trail[j]].rstrip()
    lead = _in_sequence([_edge_options(lines[i], True) for i in idx])
    if _numbered(lead, len(idx)):
        for j, i in enumerate(idx):
            if lead[j] is not None:
                lines[i] = lines[i][lead[j]:].lstrip()
    return "\n".join(lines)


def methods_from_text(text):
    text = strip_line_numbers(text)
    starts = list(PDF_START.finditer(text))
    if not starts:
        return []
    s = starts[0].end() if len(starts) == 1 else starts[-1].end()
    m = PDF_END.search(text, s)
    chunk = text[s: m.start() if m else len(text)]
    paras = [ws(p) for p in re.split(r"\n\s*\n", chunk) if ws(p)]
    if len(paras) <= 1:  # pypdf often has no blank lines: re-join lines
        paras = [ws(chunk)]
    return [{"section": "Methods", "text": p, "kind": "p"} for p in paras]


def pdf_text(data, max_pages=60):
    """Text of a PDF given as bytes (pypdf). ApiError 422 if it cannot be read."""
    import io
    from pypdf import PdfReader
    from pypdf.errors import PdfReadError
    try:
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted:
            raise ApiError(422, "Encrypted PDF.")
        return "\n".join((pg.extract_text() or "") for pg in reader.pages[:max_pages])
    except PdfReadError:
        raise ApiError(422, "Unreadable PDF.")


def cmd_pdf(a):
    from pypdf import PdfReader
    from pypdf.errors import PdfReadError
    p = Path(a.file)
    try:
        if not p.is_file() or p.stat().st_size > 30 * 1024 * 1024:
            raise ApiError(400, "PDF missing or larger than 30 MB.")
        with p.open("rb") as fh:
            if fh.read(5) != b"%PDF-":
                raise ApiError(415, "Not a PDF file.")
        reader = PdfReader(str(p))
        if reader.is_encrypted:
            raise ApiError(422, "Encrypted PDF.")
        text = "\n".join((pg.extract_text() or "") for pg in reader.pages[:60])
    except PdfReadError:
        print(json.dumps({"error": "Unreadable PDF.", "status": 422}))
        sys.exit(1)
    except ApiError as e:
        print(json.dumps({"error": e.message, "status": e.status}))
        sys.exit(1)
    blocks = methods_from_text(text)
    rec = {"id": "upload", "doi": None, "pmid": None, "title": p.name, "date": None, "server": "PDF upload",
           "selection": "on_demand", "status": "ok" if blocks else "no_methods_section", "blocks": blocks}
    print(json.dumps(build_report(rec, Matcher(load_db())), ensure_ascii=False, indent=1))


# ----------------------------------------------------------------------------- CLI
def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest="cmd", required=True)
    f = sub.add_parser("fetch")
    f.add_argument("--per-month-journals", type=int, default=12)
    f.add_argument("--per-month-preprints", type=int, default=3)
    f.add_argument("--per-target", type=int, default=6)
    f.add_argument("--no-counts", dest="counts", action="store_false")
    f.add_argument("--targeted", nargs="*", default=["L-02", "HL-7702", "SMMC-7721", "BT-20", "HEp-2", "Chang liver",
                                                       "MDA-MB-435", "HBL-100", "INT 407"])
    f.add_argument("--workers", type=int, default=10)
    f.set_defaults(fn=cmd_fetch)
    s = sub.add_parser("scan")
    s.add_argument("--no-openalex", action="store_true")
    s.add_argument("--seed", type=int, default=2026)
    s.set_defaults(fn=cmd_scan)
    l = sub.add_parser("lookup")
    g = l.add_mutually_exclusive_group(required=True)
    g.add_argument("--doi")
    g.add_argument("--pmid")
    l.set_defaults(fn=cmd_lookup)
    p = sub.add_parser("pdf")
    p.add_argument("file")
    p.set_defaults(fn=cmd_pdf)
    a = ap.parse_args()
    a.fn(a)


if __name__ == "__main__":
    main()
