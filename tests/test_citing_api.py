"""citing_api: on-request citing papers (network replaced by fakes)."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import audit_preprints as ap  # noqa: E402
import citing_api as ca  # noqa: E402


def work(i, pmc=True):
    ids = {"pmcid": f"https://www.ncbi.nlm.nih.gov/pmc/articles/{i}"} if pmc else {}
    return {"id": f"https://openalex.org/W{i}", "doi": None, "ids": ids, "display_name": f"Paper {i}",
            "publication_year": 2026, "type": "article"}


class Validate(unittest.TestCase):
    def test_bad_inputs_are_400(self):
        for p in ({"openalex_id": "x", "parent_acs": []}, {"openalex_id": "W1", "parent_acs": "CVCL_0534"},
                  {"openalex_id": "W1", "parent_acs": ["../etc"]}):
            with self.assertRaises(ap.ApiError) as c:
                ca.validate(p)
            self.assertEqual(c.exception.status, 400)

    def test_url_id_accepted(self):
        self.assertEqual(ca.validate({"openalex_id": "https://openalex.org/W12", "parent_acs": ["CVCL_0534"]}),
                         ("W12", {"CVCL_0534"}))


class Entry(unittest.TestCase):
    def setUp(self):
        self._list, self._read, self._sum = ca.list_citing, ca.pf.ncbi_record, ca.cd.summarise
        self.read = []

    def tearDown(self):
        ca.list_citing, ca.pf.ncbi_record, ca.cd.summarise = self._list, self._read, self._sum
        ap.set_deadline(None)

    def run_with(self, works, records):
        ca.list_citing = lambda wid: (works, len(works) + 5)

        def rec(p, matcher, known):
            self.read.append(p)
            return records.get(p)
        ca.pf.ncbi_record = rec
        ca.cd.summarise = lambda r, m: r  # the fake record is already a summary
        return ca.citing_entry({"openalex_id": "W1", "parent_acs": ["CVCL_0534"]}, matcher=None)

    def test_groups_cap_and_counts(self):
        same = {"status": "ok", "lines": [{"ac": "CVCL_0534", "cell_line": "SMMC-7721", "tier": "CRITICAL_NO_STOCK",
                                           "severity": "high", "sentence": "s", "match": [0, 1], "section": "M"}]}
        works = [work(i) for i in range(1, ca.READ_LIMIT + 3)] + [work(999, pmc=False)]
        e = self.run_with(works, {"PMC1": same, "PMC2": {"status": "ok", "lines": []}})
        groups = {c["pmcid"]: (c["group"], c["reason"]) for c in e["children"]}
        self.assertEqual(groups["PMC1"][0], "same_line")
        self.assertEqual(groups["PMC2"][0], "no_listed_line")
        self.assertEqual(groups["PMC3"], ("not_read", "no open full text in NCBI PMC"))
        self.assertEqual(groups[f"PMC{ca.READ_LIMIT + 2}"][1], ca.cd.NOT_READ["over_limit"])
        self.assertEqual(groups[None], ("not_read", "no full text in NCBI PMC"))
        self.assertEqual(len(self.read), ca.READ_LIMIT)
        self.assertEqual(e["citing_total"], len(works) + 5)
        self.assertEqual(e["children"][0]["lines"][0]["review"], "pending")  # never human-reviewed here
        self.assertEqual(e["mode"], "on_request")


if __name__ == "__main__":
    unittest.main()
