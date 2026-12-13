#!/usr/bin/env python3
"""On-request citing papers for one report (the offline equivalent is scripts/citation_descendants.py).

Called through scripts/engine_api.py with {"kind": "citing", "openalex_id": "W123", "parent_acs": ["CVCL_0534"]}.
  1. OpenAlex: the most recent works citing the report (one request, at most LIST_LIMIT).
  2. For at most READ_LIMIT of them with a PMCID, the Methods section from NCBI PMC (JATS XML), read by the
     frozen engine v2. NCBI allows 3 requests per second without a key: 3 workers.
  3. Each citing paper is grouped exactly as offline (citation_descendants.make_child).
Never part of the audit path: a failure here never touches /api/audit. Nothing is human-reviewed in this
mode: every "same line" link is pending.
"""
import datetime
import os
import re
import time
from concurrent.futures import ThreadPoolExecutor

import audit_preprints as ap
import citation_descendants as cd
import paper_fetch as pf
ENGINE_VERSION = ap.ENGINE_VERSION  # follows CELLLEDGER_ENGINE (audit_preprints)

LIST_LIMIT = 200
READ_LIMIT = 25
WORKERS = 3
BUDGET_S = 48          # the route and the Python function stop at 60 s
SAFETY_S = 4           # no new paper is started this close to the budget
W_ID = re.compile(r"^W\d{1,12}$")
AC = re.compile(r"^CVCL_[A-Z0-9]{4,6}$")


def validate(payload):
    wid = str(payload.get("openalex_id") or "").rstrip("/").rsplit("/", 1)[-1]
    if not W_ID.match(wid):
        raise ap.ApiError(400, "A valid OpenAlex work id (W...) is required.")
    acs = payload.get("parent_acs")
    if not isinstance(acs, list) or len(acs) > 30 or not all(isinstance(a, str) and AC.match(a) for a in acs):
        raise ap.ApiError(400, "parent_acs must be a list of Cellosaurus accessions (CVCL_...).")
    return wid, set(acs)


def list_citing(wid):
    params = {"filter": f"cites:{wid}", "per-page": LIST_LIMIT, "sort": "publication_date:desc",
              "select": "id,doi,ids,display_name,publication_year,type"}
    if os.environ.get("OPENALEX_API_KEY"):
        params["api_key"] = os.environ["OPENALEX_API_KEY"]
    d = ap.http_get(cd.OPENALEX, params, retries=2, timeout=15, as_json=True)
    return d.get("results", []), int((d.get("meta") or {}).get("count") or 0)


def read_methods(pmcids, matcher, deadline):
    """{pmcid: summary}. A paper not started before the deadline is marked time_budget."""
    def one(p):
        if time.monotonic() > deadline - SAFETY_S:
            return p, {"status": "time_budget", "lines": []}
        rec = pf.ncbi_record(p, matcher, {})
        if rec is None:
            late = time.monotonic() > deadline - 2
            return p, {"status": "time_budget" if late else "no_open_body", "lines": []}
        return p, cd.summarise(rec, matcher)

    with ThreadPoolExecutor(WORKERS) as ex:
        return dict(ex.map(one, pmcids))


def citing_entry(payload, matcher):
    wid, parent_acs = validate(payload)
    start = time.monotonic()
    deadline = start + BUDGET_S
    ap.set_deadline(BUDGET_S)
    works, total = list_citing(wid)
    with_pmc = [p for p in (cd.pmcid_of(c) for c in works) if p]
    to_read = list(dict.fromkeys(with_pmc))[:READ_LIMIT]  # most recent first (OpenAlex sort)
    results = read_methods(to_read, matcher, deadline) if to_read else {}
    over = {"status": "over_limit", "lines": []}
    children = []
    for c in works:
        p = cd.pmcid_of(c)
        res = results.get(p, over) if p else None
        children.append(cd.make_child(c, parent_acs, res, source="NCBI PMC"))
    cd.sort_children(children)
    read = sum(1 for r in results.values() if r["status"] in ("ok", "no_methods_section"))
    return {
        "openalex_id": f"https://openalex.org/{wid}", "status": "ok", "note": None, "children": children,
        "mode": "on_request", "fulltext_source": "NCBI PMC", "engine_version": ENGINE_VERSION,
        "citing_total": total, "listed": len(works), "read_limit": READ_LIMIT, "read_attempted": len(to_read),
        "read_ok": read, "seconds": round(time.monotonic() - start, 1),
        "computed_at": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
    }
