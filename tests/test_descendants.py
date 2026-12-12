"""citation_descendants: grouping of citing papers and the human review sheet (no network)."""
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import citation_descendants as cd  # noqa: E402


class Classify(unittest.TestCase):
    P = {"CVCL_0534": "SMMC-7721"}

    def test_no_fulltext(self):
        self.assertEqual(cd.classify(self.P, None), ("not_read", "no full text in Europe PMC"))

    def test_no_methods(self):
        self.assertEqual(cd.classify(self.P, {"status": "no_methods_section", "lines": []}),
                         ("not_read", "no Methods section found"))

    def test_fulltext_error(self):
        self.assertEqual(cd.classify(self.P, {"status": "fulltext_unavailable_502", "lines": []})[0], "not_read")

    def test_same_other_none(self):
        same = {"status": "ok", "lines": [{"ac": "CVCL_0534"}, {"ac": "CVCL_X"}]}
        other = {"status": "ok", "lines": [{"ac": "CVCL_X"}]}
        none = {"status": "ok", "lines": []}
        self.assertEqual(cd.classify(self.P, same)[0], "same_line")
        self.assertEqual(cd.classify(self.P, other)[0], "other_line")
        self.assertEqual(cd.classify(self.P, none)[0], "no_listed_line")

    def test_pmcid_normalised(self):
        self.assertEqual(cd.pmcid_of({"ids": {"pmcid": "https://www.ncbi.nlm.nih.gov/pmc/articles/123"}}), "PMC123")
        self.assertEqual(cd.pmcid_of({"ids": {"pmcid": "PMC9"}}), "PMC9")
        self.assertIsNone(cd.pmcid_of({"ids": {}}))


class Review(unittest.TestCase):
    def test_status_needs_a_labeller(self):
        self.assertEqual(cd.review_status(None), "pending")
        self.assertEqual(cd.review_status({cd.HUMAN: "yes", "labeller": ""}), "pending")
        self.assertEqual(cd.review_status({cd.HUMAN: "yes", "labeller": "A"}), "confirmed")
        self.assertEqual(cd.review_status({cd.HUMAN: "No", "labeller": "A"}), "rejected")
        self.assertEqual(cd.review_status({cd.HUMAN: "unsure", "labeller": "A"}), "unsure")

    def test_rewrite_keeps_human_columns_and_labelled_rows(self):
        with tempfile.TemporaryDirectory() as t:
            path = Path(t) / "r.csv"
            base = {c: "" for c in cd.REVIEW_COLS}
            row = {**base, "parent_report_id": "1", "citing_pmcid": "PMC1", "ac": "CVCL_A"}
            gone = {**base, "parent_report_id": "2", "citing_pmcid": "PMC2", "ac": "CVCL_B"}
            cd.write_review([row, gone], {}, path)
            old = cd.load_review(path)
            old[("1", "PMC1", "CVCL_A")].update({cd.HUMAN: "yes", "labeller": "A"})
            old[("2", "PMC2", "CVCL_B")].update({cd.HUMAN: "no", "labeller": "A"})
            n = cd.write_review([{k: v for k, v in row.items() if k not in (cd.HUMAN, "labeller", "human_notes")}],
                                old, path)
            again = cd.load_review(path)
            self.assertEqual(n, 2)
            self.assertEqual(cd.review_status(again[("1", "PMC1", "CVCL_A")]), "confirmed")
            self.assertEqual(cd.review_status(again[("2", "PMC2", "CVCL_B")]), "rejected")


if __name__ == "__main__":
    unittest.main()
