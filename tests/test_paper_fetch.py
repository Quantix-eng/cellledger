"""Offline tests for scripts/paper_fetch.py (on-demand audit: NCBI PMC first, Europe PMC second). No network.
Each case fakes the HTTP answers and checks the route taken and the error code the web page acts on.
Run: .venv/bin/python -m unittest discover -s tests -v"""
import json
import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import audit_preprints as ap  # noqa: E402
import engine_api as E  # noqa: E402
import paper_fetch as pf  # noqa: E402

METHODS = "<sec sec-type='methods'><title>Materials and methods</title><p>{}</p></sec>"


def jats(methods_text=None, doi="10.1234/abc", pmid="111", title="A paper", body=True):
    sec = METHODS.format(methods_text) if methods_text else "<sec><title>Introduction</title><p>Hello.</p></sec>"
    return (f"<pmc-articleset><article article-type='research-article'><front>"
            f"<journal-meta><journal-title-group><journal-title>J Test</journal-title></journal-title-group></journal-meta>"
            f"<article-meta><article-id pub-id-type='pmid'>{pmid}</article-id><article-id pub-id-type='doi'>{doi}</article-id>"
            f"<title-group><article-title>{title}</article-title></title-group>"
            f"<pub-date pub-type='epub'><day>3</day><month>2</month><year>2026</year></pub-date></article-meta></front>"
            + (f"<body>{sec}</body>" if body else "") + "</article></pmc-articleset>").encode()


class Fake:
    """Answers http_get by URL. Records every URL asked, so a test can check Europe PMC was never called."""

    def __init__(self, idconv=None, efetch=None, search=None, fulltext=None):
        self.idconv, self.efetch, self.search, self.fulltext, self.calls = idconv, efetch, search, fulltext, []

    def __call__(self, url, params=None, retries=3, timeout=40, as_json=False):
        self.calls.append(url)
        for key, ans in (("idconv", self.idconv), ("efetch", self.efetch), ("/search", self.search),
                         ("fullTextXML", self.fulltext)):
            if key in url:
                if isinstance(ans, Exception):
                    raise ans
                if ans is None:
                    raise AssertionError(f"unexpected call {url}")
                return ans
        raise AssertionError(f"unexpected call {url}")

    def used(self, key):
        return any(key in u for u in self.calls)


def idconv(pmcid=None, doi="10.1234/abc", pmid=111):
    rec = {"doi": doi, "requested-id": doi}
    rec.update({"pmcid": pmcid, "pmid": pmid} if pmcid else {"status": "error", "errmsg": "Identifier not found in PMC"})
    return {"status": "ok", "records": [rec]}


def search(*results):
    return {"resultList": {"result": list(results)}}


PPR_NO_TEXT = {"id": "PPR1001", "source": "PPR", "doi": "10.64898/2026.11.25.1", "title": "Preprint", "inEPMC": "N",
               "isOpenAccess": "N", "bookOrReportDetails": {"publisher": "bioRxiv"}}
PPR_TEXT = {**PPR_NO_TEXT, "inEPMC": "Y", "isOpenAccess": "Y"}


def run(fake, kind, value):
    with mock.patch.object(ap, "http_get", fake):
        return E.run({"kind": kind, "value": value})


class FastPath(unittest.TestCase):
    def test_doi_in_pmc_is_read_from_ncbi_without_europe_pmc(self):
        f = Fake(idconv=idconv("PMC9"), efetch=jats("SMMC-7721 cells (Cell Bank, Shanghai) were cultured."))
        with mock.patch.object(ap, "openalex_attention", return_value=None):
            s, rep = run(f, "doi", "10.1234/ABC")
        self.assertEqual(s, 200, rep)
        self.assertFalse(f.used("/search") or f.used("fullTextXML"))
        self.assertEqual((rep["pmcid"], rep["doi"], rep["pmid"], rep["fulltext_source"]), ("PMC9", "10.1234/abc", "111", "NCBI PMC"))
        self.assertEqual((rep["title"], rep["date"], rep["server"], rep["doc_type"]), ("A paper", "2026-02-03", "J Test", "journal_article"))
        self.assertEqual(rep["findings"][0]["cell_line"], "SMMC-7721")

    def test_pmid_missing_from_front_matter_is_filled_by_the_id_converter(self):
        f = Fake(idconv=idconv("PMC9", pmid=222), efetch=jats("Mice were housed.", pmid=""))
        with mock.patch.object(ap, "openalex_attention", return_value=None):
            s, rep = run(f, "pmid", "222")
        self.assertEqual((s, rep["pmid"]), (200, "222"))

    def test_no_methods_in_pmc_text_is_422_without_asking_europe_pmc(self):
        f = Fake(idconv=idconv("PMC9"), efetch=jats(None))
        s, body = run(f, "doi", "10.1234/abc")
        self.assertEqual((s, body["code"], body["retryable"]), (422, "no_methods", False))
        self.assertFalse(f.used("/search"))

    def test_pmc_without_open_body_falls_back_to_europe_pmc(self):
        med = {"id": "111", "source": "MED", "pmid": "111", "pmcid": "PMC9", "doi": "10.1234/abc", "inEPMC": "Y", "isOpenAccess": "N"}
        f = Fake(idconv=idconv("PMC9"), efetch=jats(None, body=False), search=search(med))
        s, body = run(f, "doi", "10.1234/abc")
        self.assertEqual((s, body["code"]), (422, "no_open_fulltext"))
        self.assertFalse(f.used("fullTextXML"))

    def test_ncbi_down_falls_back_to_europe_pmc(self):
        med = {"id": "111", "source": "MED", "pmid": "111", "pmcid": "PMC9", "doi": "10.1234/abc", "inEPMC": "Y", "isOpenAccess": "Y"}
        f = Fake(idconv=ap.ApiError(502, "down"), search=search(med), fulltext=jats("Mice were housed."))
        with mock.patch.object(ap, "openalex_attention", return_value=None):
            s, rep = run(f, "doi", "10.1234/abc")
        self.assertEqual((s, rep["fulltext_source"]), (200, "Europe PMC"))


class Preprints(unittest.TestCase):
    def test_preprint_without_text_is_refused_at_once(self):
        f = Fake(idconv=idconv(doi="10.64898/2026.11.25.1"), search=search(PPR_NO_TEXT))
        s, body = run(f, "doi", "10.64898/2026.11.25.1")
        self.assertEqual((s, body["code"], body["retryable"]), (422, "no_open_fulltext", False))
        self.assertEqual(body["paper_url"], "https://doi.org/10.64898/2026.11.25.1")
        self.assertFalse(f.used("fullTextXML"))  # the 54 s wait for a 500 is gone

    def test_preprint_with_text_is_read_from_europe_pmc(self):
        f = Fake(idconv=idconv(doi="10.64898/2026.11.25.1"), search=search(PPR_TEXT), fulltext=jats("HeLa cells were purchased from ATCC."))
        with mock.patch.object(ap, "openalex_attention", return_value=None):
            s, rep = run(f, "doi", "10.64898/2026.11.25.1")
        self.assertEqual((s, rep["europepmc_id"], rep["doc_type"], rep["fulltext_source"]), (200, "PPR1001", "preprint", "Europe PMC"))

    def test_preprint_not_indexed_yet(self):
        f = Fake(idconv=idconv(doi="10.64898/2026.12.12.9"), search=search())
        s, body = run(f, "doi", "10.64898/2026.12.12.9")
        self.assertEqual((s, body["code"]), (404, "not_indexed"))

    def test_unknown_journal_doi_is_not_found(self):
        f = Fake(idconv=idconv(doi="10.9999/nope"), search=search({"doi": "10.9999/other", "id": "1", "source": "MED"}))
        s, body = run(f, "doi", "10.9999/nope")
        self.assertEqual((s, body["code"]), (404, "not_found"))

    def test_europe_pmc_500_on_full_text_is_retryable(self):
        f = Fake(search=search(PPR_TEXT), fulltext=ap.ApiError(502, "Europe PMC full text unavailable (500)"))
        s, body = run(f, "ppr", "PPR1001")
        self.assertEqual((s, body["code"], body["retryable"]), (502, "upstream_error", True))

    def test_slow_full_text_is_504_retryable(self):
        f = Fake(search=search(PPR_TEXT), fulltext=ap.ApiError(504, "time budget exhausted"))
        s, body = run(f, "ppr", "PPR1001")
        self.assertEqual((s, body["code"], body["retryable"]), (504, "upstream_slow", True))

    def test_search_down_is_retryable(self):
        f = Fake(search=ap.ApiError(502, "upstream unreachable"))
        s, body = run(f, "ppr", "PPR1001")
        self.assertEqual((s, body["code"], body["retryable"]), (502, "upstream_error", True))


class Body(unittest.TestCase):
    def test_every_error_has_a_code_and_retryable(self):
        s, body = E.run({"kind": "doi", "value": "nope"})
        self.assertEqual((s, body["code"], body["retryable"]), (400, "invalid_input", False))
        json.dumps(body)


if __name__ == "__main__":
    unittest.main()
