"""Offline tests for the web entry point of the engine (scripts/engine_api.py). No network.
Run: .venv/bin/python -m unittest discover -s tests -v"""
import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import audit_preprints as ap  # noqa: E402
import engine_api as E  # noqa: E402


def blocks(*texts):
    return {"kind": "blocks", "title": "paper.pdf", "blocks": [{"text": t} for t in texts]}


class BadInput(unittest.TestCase):
    def check(self, payload, status):
        s, body = E.run(payload)
        self.assertEqual(s, status, payload)
        self.assertIn("error", body)
        self.assertEqual(body["status"], status)

    def test_not_an_object(self):
        for p in (None, [], "x", 5):
            self.check(p, 400)

    def test_unknown_kind(self):
        self.check({"kind": "url", "value": "http://169.254.169.254/"}, 400)
        self.check({}, 400)

    def test_bad_identifiers_are_400_and_never_reach_the_network(self):
        with mock.patch.object(ap, "http_get", side_effect=AssertionError("network used")):
            for kind, value in (("doi", "not-a-doi"), ("doi", '10.1234/a"b'), ("doi", "10.1234/a\\b"), ("doi", ""),
                                ("doi", 5), ("doi", "10.1234/" + "a" * 300), ("pmid", "abc"), ("pmid", "1; DROP"),
                                ("pmcid", "PMC"), ("pmcid", "12"), ("ppr", "PPR"), ("ppr", "x")):
                self.check({"kind": kind, "value": value}, 400)

    def test_blocks_limits(self):
        self.check({"kind": "blocks", "blocks": []}, 400)
        self.check({"kind": "blocks", "blocks": "text"}, 400)
        self.check({"kind": "blocks", "blocks": [{"text": 5}]}, 400)
        self.check({"kind": "blocks", "blocks": [{"text": "   "}]}, 400)
        self.check({"kind": "blocks", "blocks": [{"text": "a"}] * (E.MAX_BLOCKS + 1)}, 413)
        self.check({"kind": "blocks", "blocks": [{"text": "a" * E.MAX_BLOCK_CHARS}] * 30}, 413)


class Pdf(unittest.TestCase):
    def test_finds_table1_line_and_str_claim(self):
        s, rep = E.run(blocks("SMMC-7721 cells (Cell Bank, Shanghai) were authenticated by STR profiling."))
        self.assertEqual(s, 200)
        f = rep["findings"][0]
        self.assertEqual((f["cell_line"], f["tier"]), ("SMMC-7721", "CRITICAL_NO_STOCK"))
        self.assertIn("IMPOSSIBLE_STR_CLAIM", f["flags"])
        self.assertEqual(rep["doc_type"], "uploaded_pdf")
        self.assertEqual(rep["stats"]["engine"], E.ap.ENGINE_VERSION)  # follows CELLLEDGER_ENGINE

    def test_clean_text_is_clean_not_an_error(self):
        s, rep = E.run(blocks("Mice were housed in groups of five under a 12 h light cycle."))
        self.assertEqual((s, rep["severity"], rep["findings"]), (200, "none", []))

    def test_title_is_a_file_name_without_path_or_control_characters(self):
        self.assertEqual(E.clean_title("C:\\Users\\me\\my paper.pdf"), "my paper")
        self.assertEqual(E.clean_title("/home/x/../../etc/passwd\x00.pdf"), "passwd")
        self.assertEqual(E.clean_title(None), "Uploaded PDF")
        self.assertEqual(len(E.clean_title("a" * 1000)), E.MAX_TITLE)

    def test_markup_in_text_is_data(self):
        s, rep = E.run(blocks("<script>alert(1)</script> HeLa cells were purchased from ATCC."))
        self.assertEqual(s, 200)  # analysed as text; the UI escapes it


class Paper(unittest.TestCase):
    def test_upstream_down_is_a_clear_5xx(self):
        with mock.patch.object(ap, "http_get", side_effect=ap.ApiError(502, "upstream unreachable")):
            s, body = E.run({"kind": "doi", "value": "10.1234/abc"})
        self.assertEqual(s, 502)
        self.assertIn("error", body)

    def test_budget_exhausted_is_504_with_a_plain_message(self):
        with mock.patch.object(ap, "http_get", side_effect=ap.ApiError(504, "time budget exhausted")):
            s, body = E.run({"kind": "doi", "value": "10.1234/abc"})
        self.assertEqual(s, 504)
        self.assertIn("slowly", body["error"])

    def test_unexpected_exception_is_a_500_without_details(self):
        with mock.patch.object(E.pf, "fetch_paper", side_effect=RuntimeError("secret path /x")):
            s, body = E.run({"kind": "doi", "value": "10.1234/abc"})
        self.assertEqual(s, 500)
        self.assertNotIn("secret", body["error"])

    def test_search_result_for_another_paper_is_refused(self):
        other = [{"doi": "10.9999/other", "pmid": "1", "pmcid": "PMC1", "source": "MED", "id": "1"}]
        with mock.patch.object(ap, "epmc_search", return_value=other):
            with self.assertRaises(ap.ApiError) as c:
                ap.resolve_record(doi="10.1234/asked")
        self.assertEqual(c.exception.status, 404)

    def test_deadline_stops_requests(self):
        ap.set_deadline(-1)
        try:
            with self.assertRaises(ap.ApiError) as c:
                ap.http_get("https://example.invalid/")
            self.assertEqual(c.exception.status, 504)
        finally:
            ap.set_deadline(None)


if __name__ == "__main__":
    unittest.main()
