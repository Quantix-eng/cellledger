#!/usr/bin/env python3
"""Web entry point of the CellLedger detection engine (detector.py v2).

One function, `run(payload)`, returns (http_status, json_body). It is used by
  - api/engine.py          the Vercel Python function (production),
  - `python scripts/engine_api.py`  reads one JSON payload on stdin, prints {"status", "body"} (local dev, tests).
It never reads a file the user names and never fetches a URL the user typed: it only receives an identifier
(DOI, PMID, PMCID) that it sends to Europe PMC, or the Methods text extracted in the browser.

Payloads
  {"kind": "doi" | "pmid" | "pmcid" | "ppr", "value": "..."}      audit a paper: NCBI PMC or Europe PMC full text
                                                                   (scripts/paper_fetch.py), + OpenAlex
  {"kind": "blocks", "title": "file.pdf", "blocks": [{"text": "..."}]}   audit Methods text sent by the browser
  {"kind": "citing", "openalex_id": "W123", "parent_acs": ["CVCL_..."]}  papers citing a report, their Methods
                                                                   read from NCBI PMC (scripts/citing_api.py)
Every error is {"error": "clear message", "status": 4xx|5xx, "code": "...", "retryable": bool, "paper_url"?}:
invalid input is never a raw 500. Codes: invalid_input, not_found, not_indexed, no_open_fulltext, no_methods,
pdf_unavailable (bioRxiv/medRxiv refused the PDF: paper_url is the direct PDF link for a guided upload),
upstream_slow, upstream_error, engine_error.
"""
import json
import re
import sys
import unicodedata
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import audit_preprints as ap  # noqa: E402
import paper_fetch as pf  # noqa: E402

FETCH_BUDGET_S = 48      # NCBI PMC / Europe PMC lookup + full text
TOTAL_BUDGET_S = 54      # + OpenAlex; the Vercel function is set to 60 s
MAX_BLOCKS = 3000
MAX_BLOCK_CHARS = 20_000
MAX_TOTAL_CHARS = 400_000
MAX_TITLE = 160
CONTROL = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")

_matcher = None


def matcher():
    global _matcher
    if _matcher is None:
        _matcher = ap.Matcher(ap.load_db())
    return _matcher


def _err(status, message, code=None, retryable=False, paper_url=None):
    body = {"error": message, "status": status, "code": code or ("invalid_input" if status < 500 else "engine_error"),
            "retryable": retryable}
    if paper_url:
        body["paper_url"] = paper_url
    return status, body


def clean_blocks(raw):
    """Validate and normalise Methods blocks sent by the browser. Raises ApiError."""
    if not isinstance(raw, list) or not raw:
        raise ap.ApiError(400, "No Methods text was sent.")
    if len(raw) > MAX_BLOCKS:
        raise ap.ApiError(413, "The Methods section is too long.")
    out, total = [], 0
    for b in raw:
        text = b.get("text") if isinstance(b, dict) else b
        if not isinstance(text, str):
            raise ap.ApiError(400, "Methods blocks must be text.")
        text = ap.ws(CONTROL.sub(" ", unicodedata.normalize("NFC", text)))[:MAX_BLOCK_CHARS]
        if not text:
            continue
        total += len(text)
        if total > MAX_TOTAL_CHARS:
            raise ap.ApiError(413, "The Methods section is too long.")
        out.append({"section": "Methods", "text": text, "kind": "p"})
    if not out:
        raise ap.ApiError(400, "The Methods text is empty.")
    return out


def clean_title(raw):
    t = raw if isinstance(raw, str) else ""
    t = re.split(r"[\\/]", CONTROL.sub(" ", t))[-1]  # a file name, never a path
    t = ap.ws(re.sub(r"\.pdf$", "", t, flags=re.I))[:MAX_TITLE]
    return t or "Uploaded PDF"


def audit_paper(kind, value):
    ap.set_deadline(FETCH_BUDGET_S)
    rec = pf.fetch_paper(kind, value, matcher())  # NCBI PMC first, Europe PMC second; AuditError on failure
    if rec["status"] != "ok":  # "no_methods_section": the text exists but has no Methods heading we recognise
        raise pf.AuditError(422, "no_methods",
                            "The full text has no Methods section that CellLedger recognises, and only the Methods "
                            "section is checked. Upload the PDF if its Methods heading is different.",
                            paper_url=pf.paper_url_of(rec))
    rep = ap.build_report(rec, matcher())
    rep["doc_type"] = rec.get("doc_type")
    rep["fulltext_source"] = rec.get("fulltext_source")  # NCBI PMC | Europe PMC | bioRxiv PDF | medRxiv PDF
    # "published": the visitor gave a preprint, its published version (in PMC) was analysed instead
    rep["analysed_version"] = rec.get("analysed_version") or ("preprint" if rec.get("doc_type") == "preprint" else None)
    rep["preprint_doi"] = rec.get("preprint_doi")
    rep["published_doi"] = rec.get("published_doi")
    # OpenAlex gets what is left of the budget; it never fails the audit (status "unavailable" instead)
    ap.set_deadline(max(4, TOTAL_BUDGET_S - FETCH_BUDGET_S))
    rep["openalex"] = ap.openalex_attention(rep.get("doi"), rep.get("pmid"), rep.get("pmcid"))
    return rep


def audit_blocks(title, raw_blocks):
    blocks = clean_blocks(raw_blocks)
    rec = {"id": "upload", "doi": None, "pmid": None, "pmcid": None, "title": clean_title(title), "date": None,
           "server": "PDF upload", "selection": "on_demand_pdf", "status": "ok", "blocks": blocks}
    rep = ap.build_report(rec, matcher())
    rep["doc_type"] = "uploaded_pdf"
    return rep


def run(payload):
    try:
        if not isinstance(payload, dict):
            raise ap.ApiError(400, "The request must be a JSON object.")
        kind = payload.get("kind")
        if kind in ("doi", "pmid", "pmcid", "ppr"):
            return 200, audit_paper(kind, payload.get("value"))
        if kind == "blocks":
            return 200, audit_blocks(payload.get("title"), payload.get("blocks"))
        if kind == "citing":  # papers citing a report (scripts/citing_api.py); imported here, never on the audit path
            import citing_api
            return 200, citing_api.citing_entry(payload, matcher())
        raise ap.ApiError(400, "Unknown request kind.")
    except pf.AuditError as e:
        return _err(e.status, e.message, e.code, e.retryable, e.paper_url)
    except ap.ApiError as e:
        if e.status == 504:  # the time budget ran out between two requests
            return _err(504, "The paper sources are answering slowly right now. Try again in a minute, or upload "
                        "the PDF.", "upstream_slow", True)
        if e.status >= 500:
            return _err(502, "A paper source did not answer. Try again in a minute.", "upstream_error", True)
        return _err(e.status if 400 <= e.status < 600 else 502, e.message)
    except Exception as e:  # noqa: BLE001 - last resort: a clear 500 body, never a stack trace to the user
        print(f"[engine] unexpected {type(e).__name__}: {e}", file=sys.stderr)
        return _err(500, "The analysis failed unexpectedly.", "engine_error", True)
    finally:
        ap.set_deadline(None)


if __name__ == "__main__":
    try:
        data = json.loads(sys.stdin.read(2_000_000) or "null")
    except ValueError:
        data = None
    status, body = run(data)
    sys.stdout.write(json.dumps({"status": status, "body": body}, ensure_ascii=False))
