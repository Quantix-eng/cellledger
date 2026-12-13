"""Finds and downloads one paper for the on-demand web audit (scripts/engine_api.py). Fast path first.

Measured 2026-12-13 (route probes in the commit message):
  - NCBI PMC ID converter: 0.3-0.5 s; NCBI efetch (PMC JATS XML): about 0.6 s.
  - Europe PMC search: 6-10 s; Europe PMC fullTextXML: 27 s for a preprint that has a text, and a 500 after
    54 s for a preprint that has none (the search result already says so: inEPMC = N).
So:
  1. DOI / PMID -> NCBI ID converter -> PMCID -> NCBI efetch. Most journal papers are done in about 1-2 s.
  2. Otherwise (preprints, papers outside PMC, NCBI down) -> Europe PMC search, and the full text is
     requested only when the record says Europe PMC holds an open full text. Else the visitor is told at
     once to upload the PDF, instead of waiting a minute for a 500.
The offline scan (audit_preprints.py cmd_scan) is unchanged: it still reads Europe PMC only.

Every failure is an AuditError with a stable `code` the web page maps to an action (upload PDF, retry...).
"""
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET

import audit_preprints as ap

NCBI_IDCONV = "https://pmc.ncbi.nlm.nih.gov/tools/idconv/api/v1/articles/"
NCBI_EFETCH = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi"
TOOL = "cellledger"  # NCBI asks for a tool name; no personal e-mail is sent

# DOI prefixes of preprint servers indexed by Europe PMC (bioRxiv/medRxiv, new bioRxiv, Research Square,
# Preprints.org, SSRN). Used only to choose the wording of "not found".
PREPRINT_DOI = re.compile(r"^10\.(1101|64898|21203|20944|2139)/")


class AuditError(ap.ApiError):
    """A failure the visitor can act on. code: not_found | not_indexed | no_open_fulltext | no_methods |
    upstream_slow | upstream_error. retryable: trying again later may work."""

    def __init__(self, status, code, message, retryable=False, paper_url=None):
        super().__init__(status, message)
        self.code, self.retryable, self.paper_url = code, retryable, paper_url


def _paper_url(doi=None, pmcid=None, ppr=None, pmid=None):
    if doi:
        return f"https://doi.org/{doi}"
    if pmcid:
        return f"https://pmc.ncbi.nlm.nih.gov/articles/{pmcid}/"
    if ppr:
        return f"https://europepmc.org/article/PPR/{ppr}"
    if pmid:
        return f"https://pubmed.ncbi.nlm.nih.gov/{pmid}/"
    return None


def no_open_fulltext(**ids):
    return AuditError(422, "no_open_fulltext",
                      "This paper has no open full text that CellLedger can read (PubMed Central or Europe PMC). "
                      "Upload its PDF instead: only the Methods text is sent.", paper_url=_paper_url(**ids))


# ----------------------------------------------------------------------------- input
def validate(kind, value):
    """Normalised identifier or ApiError(400). Never touches the network."""
    if not isinstance(value, str) or not value.strip() or len(value) > 250:
        raise ap.ApiError(400, "Missing or invalid identifier.")
    v = value.strip()
    if kind == "ppr":
        v = v.upper()
        if not re.fullmatch(r"PPR\d{3,12}", v):
            raise ap.ApiError(400, "Invalid preprint id. Expected something like PPR123456.")
    elif kind == "pmcid":
        v = v.upper()
        if not re.fullmatch(r"PMC\d{1,9}", v):
            raise ap.ApiError(400, "Invalid PMCID. Expected something like PMC1234567.")
    elif kind == "doi":
        v = re.sub(r"^(https?://(dx\.)?doi\.org/|doi:)", "", v.lower())
        if not re.fullmatch(r"10\.\d{4,9}/[^\s\"\\]{1,200}", v):
            raise ap.ApiError(400, "Invalid DOI. Expected something like 10.1101/2025.01.01.123456.")
    elif kind == "pmid":
        if not re.fullmatch(r"\d{1,9}", v):
            raise ap.ApiError(400, "Invalid PMID. Expected digits only.")
    else:
        raise ap.ApiError(400, "Unknown identifier type.")
    return v


# ----------------------------------------------------------------------------- NCBI PMC (fast path)
def ncbi_ids(value):
    """DOI or PMID -> {"pmcid", "pmid", "doi"} from the NCBI ID converter. {} if not in PMC or NCBI is down."""
    try:
        d = ap.http_get(NCBI_IDCONV, {"ids": value, "format": "json", "tool": TOOL}, retries=2, timeout=8,
                        as_json=True)
    except ap.ApiError:
        return {}
    for r in (d or {}).get("records") or []:
        if r.get("status") == "error" or not r.get("pmcid"):
            continue
        return {"pmcid": str(r["pmcid"]).upper(), "pmid": str(r["pmid"]) if r.get("pmid") else None,
                "doi": (r.get("doi") or "").lower() or None}
    return {}


def _text(el):
    return ap.ws("".join(el.itertext())) if el is not None else ""


def jats_meta(root, pmcid):
    """Title, identifiers, journal and date from the JATS front matter (NCBI PMC XML)."""
    art = root.find(".//article") if root.tag != "article" else root
    am = art.find("front/article-meta") if art is not None else None
    jm = art.find("front/journal-meta") if art is not None else None
    ids = {}
    if am is not None:
        for a in am.findall("article-id"):
            t = (a.get("pub-id-type") or "").lower()
            if t in ("pmid", "doi") and a.text:
                ids.setdefault(t, a.text.strip())
    date = None
    if am is not None:
        for pd in am.findall("pub-date"):
            y, m, d = pd.findtext("year"), pd.findtext("month"), pd.findtext("day")
            if y and y.strip().isdigit():
                cand = "-".join(p.strip().zfill(2) for p in (y, m or "1", d or "1") if p and p.strip().isdigit())
                if len(cand) == 10 and (date is None or cand < date):
                    date = cand  # earliest publication date, as Europe PMC's firstPublicationDate
    kind = (art.get("article-type") or "").lower() if art is not None else ""
    journal = _text(jm.find(".//journal-title")) if jm is not None else ""
    return {
        "id": pmcid, "ft_id": pmcid, "source": "PMC",
        "doc_type": "preprint" if kind == "preprint" else "journal_article",
        "doi": (ids.get("doi") or "").lower() or None, "pmid": ids.get("pmid"), "pmcid": pmcid,
        "title": _text(am.find("title-group/article-title")) if am is not None else "",
        "date": date, "server": journal or None, "license": None, "selection": "on_demand",
    }


def ncbi_record(pmcid, matcher, known):
    """Record from NCBI PMC, or None when NCBI has no usable text (then Europe PMC is asked)."""
    try:
        xml = ap.http_get(NCBI_EFETCH, {"db": "pmc", "id": pmcid, "rettype": "xml", "retmode": "xml", "tool": TOOL},
                          retries=2, timeout=15)
        root = ET.fromstring(xml)
    except (ap.ApiError, ET.ParseError):
        return None
    if root.find(".//body") is None:
        return None  # PMC holds the record but not an open XML body (publisher restriction)
    meta = jats_meta(root, pmcid)
    for k in ("doi", "pmid"):  # the ID converter is authoritative; it also fills gaps in the front matter
        if known.get(k):
            meta[k] = known[k]
    rec = ap.rec_from_xml(meta, xml, matcher)
    rec["fulltext_source"] = "NCBI PMC"
    return rec


# ----------------------------------------------------------------------------- Europe PMC
def epmc_find(kind, value):
    if kind == "ppr":
        q = f"EXT_ID:{value} AND SRC:PPR"
    elif kind == "pmcid":
        q = f"PMCID:{value}"
    elif kind == "doi":
        q = f'DOI:"{value}"'
    else:
        q = f"EXT_ID:{value} AND SRC:MED"
    try:
        d = ap.http_get(ap.EPMC + "/search", {"query": q, "format": "json", "pageSize": 5, "resultType": "core"},
                        retries=2, timeout=20, as_json=True)
    except ap.ApiError as e:
        if e.status == 504:
            raise
        raise AuditError(502, "upstream_error", "Europe PMC did not answer. Try again in a minute.", retryable=True)
    res = (d or {}).get("resultList", {}).get("result", [])
    key = {"ppr": lambda r: str(r.get("id") or "").upper(), "pmcid": lambda r: (r.get("pmcid") or "").upper(),
           "doi": lambda r: (r.get("doi") or "").lower(), "pmid": lambda r: str(r.get("pmid") or "")}[kind]
    res = [r for r in res if key(r) == value]  # the search is fuzzy: keep only the exact identifier
    res.sort(key=lambda r: (r.get("inEPMC") != "Y", r.get("isOpenAccess") != "Y"))
    return res[0] if res else None


_NOT_SEARCHED = object()


def epmc_record(kind, value, matcher, found=_NOT_SEARCHED):
    r = epmc_find(kind, value) if found is _NOT_SEARCHED else found
    ids = {"doi": value if kind == "doi" else None, "pmid": value if kind == "pmid" else None,
           "pmcid": value if kind == "pmcid" else None, "ppr": value if kind == "ppr" else None}
    if r is None:
        if (kind == "doi" and PREPRINT_DOI.match(value)) or kind == "ppr":
            raise AuditError(404, "not_indexed",
                             "This preprint is not in Europe PMC yet (new preprints usually appear there after a "
                             "few days). Upload its PDF instead.", paper_url=_paper_url(**ids))
        raise AuditError(404, "not_found",
                         "This paper was not found in PubMed Central or Europe PMC. Check the identifier, or "
                         "upload the PDF.", paper_url=_paper_url(**ids))
    meta = ap.rec_meta(r, "on_demand")
    meta["id"] = r.get("pmcid") or r.get("id")
    ids = {"doi": meta.get("doi") or ids["doi"], "pmid": meta.get("pmid"), "pmcid": meta.get("pmcid"),
           "ppr": r.get("id") if meta["source"] == "PPR" else None}
    # Europe PMC serves fullTextXML only for open-access texts it holds. Asking anyway costs up to a minute.
    if r.get("inEPMC") != "Y" or r.get("isOpenAccess") != "Y" or not meta.get("ft_id"):
        raise no_open_fulltext(**ids)
    try:
        xml = ap.http_get(f"{ap.EPMC}/{meta['ft_id']}/fullTextXML", retries=1, timeout=50)
    except ap.ApiError as e:
        if e.status == 504 or "time budget" in e.message:
            raise AuditError(504, "upstream_slow",
                             "Europe PMC is slow to deliver this full text right now. Try again in a minute, or "
                             "upload the PDF.", retryable=True, paper_url=_paper_url(**ids))
        if e.status in (404, 400):
            raise no_open_fulltext(**ids)
        raise AuditError(502, "upstream_error",
                         "Europe PMC did not deliver the full text. Try again in a minute, or upload the PDF.",
                         retryable=True, paper_url=_paper_url(**ids))
    rec = ap.rec_from_xml(meta, xml, matcher)
    rec["fulltext_source"] = "Europe PMC"
    if rec["status"] == "no_body":
        raise no_open_fulltext(**ids)
    if rec["status"] == "xml_parse_error":
        raise AuditError(502, "upstream_error", "Europe PMC sent a full text that could not be read. Try again "
                         "later, or upload the PDF.", retryable=True, paper_url=_paper_url(**ids))
    return rec


# ----------------------------------------------------------------------------- bioRxiv / medRxiv
# Most preprints have no full text in Europe PMC (inEPMC = N). bioRxiv's XML and HTML pages are behind a
# Cloudflare bot challenge, which CellLedger never bypasses; the versioned PDF is served to a plain request
# (measured 2026-12-13: 200, 2-4 MB, 1.3-4 s; medRxiv answered 403). Rules agreed with the user 2026-12-13:
# one honest request (identified User-Agent, no cookies, no browser emulation), stop at the first refusal
# (no retry), the PDF is read in memory and never stored; only the report (with the quoted sentence) is kept.
# On refusal the visitor gets the direct PDF link to download it and drop it on the page (guided upload).
RXIV_API = "https://api.biorxiv.org/details/{server}/{doi}"
RXIV_SITE = {"biorxiv": ("bioRxiv", "https://www.biorxiv.org"), "medrxiv": ("medRxiv", "https://www.medrxiv.org")}
RXIV_DOI = re.compile(r"^10\.(1101|64898)/")
MAX_PDF_BYTES = 40 * 1024 * 1024


class PdfUnavailable(Exception):
    pass


def rxiv_details(doi):
    """Latest version of a bioRxiv / medRxiv preprint from the official API, or None if it is not one."""
    if not RXIV_DOI.match(doi):
        return None
    # both servers use 10.1101 and, since 2025-2026, 10.64898; medRxiv suffixes have 8 digits
    servers = ["medrxiv", "biorxiv"] if re.search(r"\.\d{8}$", doi) else ["biorxiv", "medrxiv"]
    for server in servers:
        try:
            d = ap.http_get(RXIV_API.format(server=server, doi=doi), retries=2, timeout=8, as_json=True)
        except ap.ApiError:
            continue
        coll = [c for c in (d or {}).get("collection") or [] if (c.get("doi") or "").lower() == doi]
        if not coll:
            continue
        coll.sort(key=lambda c: int(c.get("version") or 0))
        last = coll[-1]
        published = (last.get("published") or "").strip().lower()
        name, site = RXIV_SITE[server]
        return {"server": name, "site": site, "version": int(last.get("version") or 1),
                "title": ap.ws(last.get("title") or ""), "date": coll[0].get("date"), "license": last.get("license"),
                "published": published if published.startswith("10.") else None}
    return None


def fetch_pdf(url):
    """One plain GET. PdfUnavailable on any refusal, error or non-PDF answer: never retried."""
    left = None if ap._DEADLINE[0] is None else ap._DEADLINE[0] - time.monotonic()
    if left is not None and left < 5:
        raise PdfUnavailable("no time left")
    req = urllib.request.Request(url, headers={"User-Agent": ap.UA, "Accept": "application/pdf"})
    try:
        with urllib.request.urlopen(req, timeout=25 if left is None else min(25, left - 2)) as r:
            final = urllib.parse.urlsplit(r.geturl()).hostname or ""
            if not re.search(r"(^|\.)(bio|med)rxiv\.org$", final):
                raise PdfUnavailable("redirected elsewhere")
            data = r.read(MAX_PDF_BYTES + 1)
    except urllib.error.HTTPError as e:
        raise PdfUnavailable(f"HTTP {e.code}")
    except (urllib.error.URLError, TimeoutError, ConnectionError, OSError) as e:
        raise PdfUnavailable(type(e).__name__)
    if len(data) > MAX_PDF_BYTES:
        raise PdfUnavailable("too large")
    if not data.startswith(b"%PDF-"):
        raise PdfUnavailable("not a PDF")  # e.g. a challenge page
    return data


def published_record(det, preprint_doi, matcher):
    """C. The published version of the preprint, when it is in PMC with a Methods section."""
    if not det.get("published"):
        return None
    pub = ncbi_ids(det["published"])
    if not pub.get("pmcid"):
        return None
    rec = ncbi_record(pub["pmcid"], matcher, pub)
    if rec is None or rec["status"] != "ok":
        return None
    rec.update(analysed_version="published", preprint_doi=preprint_doi)
    return rec


def rxiv_pdf_record(det, doi, matcher, ppr=None):
    """A. The preprint's own PDF. AuditError pdf_unavailable / no_methods when it cannot be used."""
    pdf_url = f"{det['site']}/content/{doi}v{det['version']}.full.pdf"
    unavailable = AuditError(
        422, "pdf_unavailable",
        f"{det['server']} did not let CellLedger download this preprint's PDF automatically. Download it with the "
        "link below, then drop it here: only its Methods text is sent.", paper_url=pdf_url)
    try:
        data = fetch_pdf(pdf_url)
        text = ap.pdf_text(data)
    except (PdfUnavailable, ap.ApiError) as e:
        print(f"[paper_fetch] {det['server']} PDF unavailable: {e}", file=sys.stderr)
        raise unavailable
    blocks = ap.methods_from_text(text)
    if not blocks:
        raise AuditError(422, "no_methods",
                         f"The {det['server']} PDF of this preprint has no Methods heading that CellLedger "
                         "recognises, and only the Methods section is checked.", paper_url=pdf_url)
    return {"id": ppr, "doi": doi, "pmid": None, "pmcid": None, "title": det["title"], "date": det["date"],
            "server": det["server"], "doc_type": "preprint", "selection": "on_demand", "status": "ok",
            "blocks": blocks, "whole_text_hits": {}, "fulltext_source": f"{det['server']} PDF",
            "analysed_version": "preprint", "published_doi": det.get("published"), "pdf_url": pdf_url}


def rxiv_flow(doi, matcher, ppr=None, epmc_found=_NOT_SEARCHED):
    """bioRxiv / medRxiv preprint: published version in PMC (C) -> preprint PDF (A) -> Europe PMC XML ->
    guided upload (B, the AuditError carries the direct PDF link). None if the DOI is not a preprint."""
    det = rxiv_details(doi)
    if det is None:
        return None
    rec = published_record(det, doi, matcher)
    if rec is not None:
        return rec
    try:
        return rxiv_pdf_record(det, doi, matcher, ppr)
    except AuditError as pdf_err:
        try:  # the few preprints that Europe PMC holds as XML
            rec = epmc_record("ppr" if ppr else "doi", ppr or doi, matcher, found=epmc_found)
            rec.setdefault("published_doi", det.get("published"))
            return rec
        except AuditError as e:
            if e.code in ("upstream_slow", "upstream_error") and pdf_err.code == "no_methods":
                raise
            raise pdf_err


# ----------------------------------------------------------------------------- entry point
def fetch_paper(kind, value, matcher):
    """Record with Methods blocks (status ok or no_methods_section), or AuditError.
    Order: NCBI PMC (about 1 s) -> bioRxiv/medRxiv (published version in PMC, else the preprint PDF) ->
    Europe PMC -> AuditError with the action to take."""
    value = validate(kind, value)
    known = {}
    if kind == "pmcid":
        known = {"pmcid": value}
    elif kind in ("doi", "pmid"):
        known = ncbi_ids(value)
    if known.get("pmcid"):
        rec = ncbi_record(known["pmcid"], matcher, known)
        if rec is not None and rec["status"] in ("ok", "no_methods_section"):
            return rec  # same XML as Europe PMC: no point asking it again for a missing Methods section
    if kind == "doi":
        rec = rxiv_flow(value, matcher)
        if rec is not None:
            return rec
    if kind == "ppr":
        r = epmc_find("ppr", value)
        doi = ((r or {}).get("doi") or "").lower()
        has_xml = r is not None and r.get("inEPMC") == "Y" and r.get("isOpenAccess") == "Y"
        if doi and not has_xml:
            rec = rxiv_flow(doi, matcher, ppr=value, epmc_found=r)
            if rec is not None:
                return rec
        return epmc_record(kind, value, matcher, found=r)
    return epmc_record(kind, value, matcher)


def paper_url_of(rec):
    return rec.get("pdf_url") or _paper_url(doi=rec.get("doi"), pmcid=rec.get("pmcid"), pmid=rec.get("pmid"))
